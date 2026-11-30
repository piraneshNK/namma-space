import { useMemo, useState } from 'react';
import { POI_CATEGORIES } from '../data/pois.js';
import { searchPOIs } from '../game/search.js';

const categories = [['all', 'All'], ...Object.entries(POI_CATEGORIES).map(([key, value]) => [key, value.label])];

/** Desktop POI finder. Opening it releases the pointer; picking a result starts navigation. */
export default function SearchPanel({ pois, index, origin, selected, onSelect, onNavigate, onClose }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const results = useMemo(
    () => searchPOIs(index, query, { pois, origin, category, limit: 30 }),
    [index, query, pois, origin, category],
  );

  return (
    <div className="poi-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="poi-panel-head">
        <div>
          <h2>Find a place</h2>
          <p className="tiny dim">{pois.length} tagged locations · indexed for search</p>
        </div>
        <button className="poi-close" aria-label="Close place search" onClick={onClose}>×</button>
      </div>

      {selected && (
        <div className="poi-detail" style={{ '--tag': POI_CATEGORIES[selected.category]?.color ?? '#22d3ee' }}>
          <div className="poi-detail-top">
            <strong>{selected.label}</strong>
            <span>{POI_CATEGORIES[selected.category]?.label ?? selected.category}</span>
          </div>
          <p>{selected.description}</p>
          <p className="tiny dim">Right-click the tag or marker to jump there.</p>
        </div>
      )}

      <input
        className="poi-search"
        autoFocus
        value={query}
        placeholder="Try kitchen, sofa, quiet, door…"
        aria-label="Search tagged places"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && results[0]) onNavigate(results[0].poi);
        }}
      />

      <div className="poi-cats">
        {categories.map(([key, label]) => (
          <button
            key={key}
            className={category === key ? 'on' : ''}
            onClick={() => setCategory(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <ul className="poi-results">
        {results.map(({ poi, distance }) => (
          <li key={poi.id}>
            <button onClick={() => onNavigate(poi)}>
              <span className="poi-result-dot" style={{ background: POI_CATEGORIES[poi.category]?.color }} />
              <span className="poi-result-body">
                <strong>{poi.label}</strong>
                <small>{poi.description}</small>
              </span>
              <span className="poi-distance">{distance.toFixed(1)} m</span>
            </button>
          </li>
        ))}
        {!results.length && <li className="poi-empty">No tagged place matches “{query}”.</li>}
      </ul>
      <p className="tiny dim poi-foot">Press <kbd>Esc</kbd> to close · Right-click a tag/marker to go there · <kbd>E</kbd> while aiming at a tag</p>
    </div>
  );
}
