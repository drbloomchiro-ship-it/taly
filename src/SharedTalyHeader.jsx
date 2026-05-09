import React from "react";
import { Bell, Bot, Menu, Plus, Search, Trophy, Zap } from "lucide-react";
import "./index.css";

const defaultHeaderItems = [
  { href: "/battles", label: "Battles", icon: Zap },
  { href: "/creator-studio", label: "Create", icon: Plus },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { id: "search", label: "Search", icon: Search },
  { href: "/notifications", label: "Notifications", icon: Bell },
];

function HeaderIcon({
  icon: Icon,
  label,
  active = false,
  expanded = undefined,
  controls = undefined,
  hasPopup = false,
  onClick = undefined,
  onPointerDown = undefined,
  href = "",
}) {
  const className = active ? "header-icon-button active" : "header-icon-button";
  const content = (
    <span className="button-icon-badge button-icon-badge-sm">
      <Icon className="h-5 w-5" />
    </span>
  );

  if (href) {
    return (
      <a className={className} href={href} aria-label={label}>
        {content}
      </a>
    );
  }

  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      aria-expanded={typeof expanded === "boolean" ? expanded : undefined}
      aria-controls={controls}
      aria-haspopup={hasPopup ? "menu" : undefined}
      onClick={onClick}
      onPointerDown={onPointerDown}
    >
      {content}
    </button>
  );
}

export default function SharedTalyHeader({
  shellClassName = "",
  menuOpen = false,
  menuControls = "shared-taly-menu",
  menuWrapRef = undefined,
  onMenuClick = undefined,
  onMenuPointerDown = undefined,
  menuFlyout = null,
  searchOpen = false,
  searchControls = "shared-taly-search",
  searchWrapRef = undefined,
  onSearchClick = undefined,
  onSearchPointerDown = undefined,
  searchFlyout = null,
  onAiClick = undefined,
  aiActive = false,
  profileOpen = false,
  profileControls = "shared-taly-profile",
  profileWrapRef = undefined,
  profileLabel = "Profile",
  onProfileClick = undefined,
  onProfilePointerDown = undefined,
  profileAvatar = null,
  profileFlyout = null,
  headerItems = defaultHeaderItems,
}) {
  return (
    <div className={["app-header-shell", shellClassName].filter(Boolean).join(" ")}>
      <div className="app-header">
        <div className="app-header-left">
          <div className="app-header-actions">
            <div className="header-menu-wrap" ref={menuWrapRef}>
              <HeaderIcon
                icon={Menu}
                label="Menu"
                active={menuOpen}
                expanded={menuOpen}
                controls={menuControls}
                hasPopup
                onClick={onMenuClick}
                onPointerDown={onMenuPointerDown}
              />
              {menuFlyout}
            </div>
          </div>

          <a href="/battles" className="app-brand-chip" aria-label="Home">
            <img src="/brand/taly-wordmark.svg" alt="TALY" className="app-brand-wordmark" />
          </a>
        </div>

        <div className="app-header-right">
          {headerItems.map((item) => {
            const Icon = item.icon;

            if (item.id === "search") {
              return (
                <div key={item.id} className="header-menu-wrap" ref={searchWrapRef}>
                  <HeaderIcon
                    icon={Icon}
                    label={item.label}
                    active={searchOpen}
                    expanded={searchOpen}
                    controls={searchControls}
                    hasPopup
                    onClick={onSearchClick}
                    onPointerDown={onSearchPointerDown}
                  />
                  {searchFlyout}
                </div>
              );
            }

            return <HeaderIcon key={item.label} icon={Icon} label={item.label} href={item.href} />;
          })}

          <button
            type="button"
            className={aiActive ? "header-ai-assist-button active" : "header-ai-assist-button"}
            aria-label="TALY AI"
            aria-pressed={aiActive}
            onClick={onAiClick}
          >
            <span className="header-ai-assist-icon">
              <Bot className="h-4 w-4" />
            </span>
            <span className="header-ai-assist-label">AI</span>
            <span className="header-ai-assist-short">AI</span>
          </button>

          <div className="header-menu-wrap" ref={profileWrapRef}>
            <button
              type="button"
              className={profileOpen ? "profile-menu-button active" : "profile-menu-button"}
              aria-label={profileLabel}
              aria-expanded={profileOpen}
              aria-controls={profileControls}
              aria-haspopup="menu"
              onClick={onProfileClick}
              onPointerDown={onProfilePointerDown}
            >
              {profileAvatar}
            </button>
            {profileFlyout}
          </div>
        </div>
      </div>
    </div>
  );
}
