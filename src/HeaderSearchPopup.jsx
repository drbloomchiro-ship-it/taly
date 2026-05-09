import { ArrowRight, Clock3, Hash, Play, Search, TrendingUp, User } from "lucide-react";

function SearchSuggestionIcon({ type }) {
  if (type === "creator") {
    return <User className="h-4 w-4" />;
  }

  if (type === "hashtag") {
    return <Hash className="h-4 w-4" />;
  }

  return <Play className="h-4 w-4" />;
}

export default function HeaderSearchPopup({
  open,
  popupRef,
  inputRef,
  query,
  recentSearches,
  trendingHashtags,
  topBattles,
  topCreators,
  suggestionGroups,
  highlightedSuggestionId,
  onClose,
  onQueryChange,
  onInputKeyDown,
  onRecentSelect,
  onTrendingSelect,
  onBattleSelect,
  onCreatorSelect,
  onSuggestionHover,
  onSuggestionSelect,
  onSeeAllResults,
}) {
  if (!open) {
    return null;
  }

  const hasQuery = Boolean(query.trim());
  const hasSuggestions = suggestionGroups.some((group) => group.items.length > 0);

  return (
    <div
      className="header-search-layer"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <section
        id="header-search-popup"
        ref={popupRef}
        className="header-search-popup"
        role="dialog"
        aria-modal="false"
        aria-label="Search TALY"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="header-search-popup-head">
          <div className="header-search-input-shell">
            <Search className="h-4 w-4" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => onQueryChange?.(event.target.value)}
              onKeyDown={onInputKeyDown}
              className="header-search-input"
              placeholder="Search battles, creators, or hashtags"
              autoFocus
              aria-label="Search battles, creators, or hashtags"
            />
          </div>
          <button type="button" className="header-search-close" onClick={onClose}>
            Close
          </button>
        </div>

        {hasQuery ? (
          <div className="header-search-results-shell">
            {hasSuggestions ? (
              suggestionGroups.map((group) => (
                <div key={group.id} className="header-search-section">
                  <div className="header-search-section-head">
                    <span>{group.label}</span>
                  </div>
                  <div className="header-search-result-list">
                    {group.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={
                          highlightedSuggestionId === item.id
                            ? "header-search-result-button active"
                            : "header-search-result-button"
                        }
                        onMouseEnter={() => onSuggestionHover?.(item.id)}
                        onFocus={() => onSuggestionHover?.(item.id)}
                        onClick={() => onSuggestionSelect?.(item)}
                      >
                        <span className="header-search-result-icon">
                          <SearchSuggestionIcon type={item.type} />
                        </span>
                        <div className="header-search-result-copy">
                          <strong>{item.title}</strong>
                          <span>{item.subtitle}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <div className="header-search-empty">
                <strong>No fast matches yet</strong>
                <p>Try a battle title, creator handle, or hashtag to open the full results page.</p>
              </div>
            )}
          </div>
        ) : (
          <div className="header-search-default-grid">
            <div className="header-search-section">
              <div className="header-search-section-head">
                <Clock3 className="h-4 w-4" />
                <span>Recent searches</span>
              </div>
              {recentSearches.length > 0 ? (
                <div className="header-search-chip-row">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      className="header-search-chip"
                      onClick={() => onRecentSelect?.(term)}
                    >
                      {term}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="header-search-empty compact">
                  <p>Your recent search terms will show up here.</p>
                </div>
              )}
            </div>

            <div className="header-search-section">
              <div className="header-search-section-head">
                <TrendingUp className="h-4 w-4" />
                <span>Trending hashtags</span>
              </div>
              <div className="header-search-chip-row">
                {trendingHashtags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="header-search-chip"
                    onClick={() => onTrendingSelect?.(tag)}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            </div>

            <div className="header-search-section">
              <div className="header-search-section-head">
                <Play className="h-4 w-4" />
                <span>Top battles</span>
              </div>
              <div className="header-search-link-list">
                {topBattles.map((battle) => (
                  <button
                    key={battle.id}
                    type="button"
                    className="header-search-link-button"
                    onClick={() => onBattleSelect?.(battle)}
                  >
                    <div className="header-search-link-copy">
                      <strong>{battle.title}</strong>
                      <span>{battle.battle}</span>
                    </div>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>

            <div className="header-search-section">
              <div className="header-search-section-head">
                <User className="h-4 w-4" />
                <span>Featured creators</span>
              </div>
              <div className="header-search-link-list">
                {topCreators.map((profile) => (
                  <button
                    key={profile.handle}
                    type="button"
                    className="header-search-link-button"
                    onClick={() => onCreatorSelect?.(profile)}
                  >
                    <div className="header-search-link-copy">
                      <strong>{profile.displayName}</strong>
                      <span>{profile.handle}</span>
                    </div>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="header-search-footer">
          <button type="button" className="header-search-see-all" onClick={onSeeAllResults}>
            <span>See all results</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
