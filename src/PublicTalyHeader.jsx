import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  Bookmark,
  Bug,
  CircleHelp,
  Crown,
  FileText,
  Gem,
  HelpCircle,
  LogIn,
  LogOut,
  Monitor,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
  User,
  Wand2,
  Zap,
} from "lucide-react";
import SharedTalyHeader from "./SharedTalyHeader";
import { signOutSupabaseSession } from "./supabaseClient";

export const PUBLIC_HEADER_ITEMS_LOGGED_IN = [
  { href: "/battles", label: "Battles", icon: Zap },
  { href: "/creator-studio", label: "Create", icon: Plus },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { id: "search", label: "Search", icon: Search },
  { href: "/notifications", label: "Notifications", icon: Bell },
];

export const PUBLIC_HEADER_ITEMS_LOGGED_OUT = [
  { href: "/battles", label: "Battles", icon: Zap },
  { href: "/auth/signup?next=%2Fcreator-studio", label: "Create", icon: Plus },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { id: "search", label: "Search", icon: Search },
  { href: "/auth/signin?next=%2Fnotifications", label: "Notifications", icon: Bell },
];

export const PUBLIC_PRIMARY_MENU_GROUPS = [
  {
    title: "Explore",
    items: [
      { icon: Zap, label: "Battles", href: "/battles" },
      { icon: Trophy, label: "Leaderboard", href: "/leaderboard" },
      { icon: Zap, label: "Live", href: "/live" },
    ],
  },
  {
    title: "Create",
    items: [
      { icon: Sparkles, label: "Creator Studio", href: "/creator-studio" },
      { icon: Send, label: "Upload video", href: "/upload-media" },
    ],
  },
  {
    title: "Support",
    items: [
      { icon: CircleHelp, label: "Help & Support", href: "/help" },
      { icon: Bug, label: "Report a Bug", action: "bug-report" },
    ],
  },
];

export const PUBLIC_AUTHENTICATED_ACCOUNT_MENU = [
  {
    title: "Viewer",
    items: [
      { icon: User, label: "Profile", href: "/profile" },
      { icon: Bell, label: "Notifications", href: "/notifications" },
      { icon: Bookmark, label: "Saved", href: "/saved" },
    ],
  },
  {
    title: "Creator & Wallet",
    items: [
      { icon: BarChart3, label: "Creator Dashboard", href: "/creator-dashboard" },
      { icon: Gem, label: "Coins", href: "/coins" },
      { icon: Crown, label: "Plans", href: "/plans" },
    ],
  },
  {
    title: "Create",
    items: [
      { icon: Sparkles, label: "Creator Studio", href: "/creator-studio" },
      { icon: Send, label: "Upload video", href: "/upload-media" },
      { icon: Wand2, label: "Edit Videos", href: "/edit-videos" },
    ],
  },
  {
    title: "Support & Policies",
    items: [
      { icon: HelpCircle, label: "Help & Support", href: "/help" },
      { icon: ShieldCheck, label: "Trust & Safety", href: "/safety" },
      { icon: FileText, label: "Terms", href: "/terms" },
      { icon: Monitor, label: "Accessibility", href: "/accessibility" },
    ],
  },
];

export const PUBLIC_GUEST_ACCOUNT_MENU = [
  {
    title: "Account",
    items: [
      { icon: LogIn, label: "Sign In", href: "/auth/signin?next=%2Fprofile" },
      { icon: User, label: "Create Account", href: "/auth/signup?next=%2Fprofile" },
    ],
  },
  {
    title: "Wallet",
    items: [{ icon: Gem, label: "Coins", href: "/auth/signin?next=%2Fcoins" }],
  },
  {
    title: "Support & Policies",
    items: [
      { icon: HelpCircle, label: "Help & Support", href: "/help" },
      { icon: Bug, label: "Report a Bug", action: "bug-report" },
      { icon: ShieldCheck, label: "Trust & Safety", href: "/safety" },
      { icon: FileText, label: "Terms", href: "/terms" },
      { icon: FileText, label: "Privacy Policy", href: "/privacy" },
      { icon: Monitor, label: "Accessibility", href: "/accessibility" },
    ],
  },
];

const quickSearchLinks = [
  { icon: Zap, label: "Battles", href: "/battles" },
  { icon: Trophy, label: "Leaderboard", href: "/leaderboard" },
  { icon: Sparkles, label: "Creator Studio", href: "/creator-studio" },
  { icon: HelpCircle, label: "Help & Support", href: "/help" },
];

function getInitials(account = {}) {
  const value = String(account.displayName || account.handle || account.email || "TALY").replace(/^@/, "").trim();
  return value
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase() || "T";
}

function HeaderFlyoutItem({ icon: Icon, label, href = "", action = "", tone = "", onClose = null, onAction = null }) {
  const className = tone === "danger" ? "flyout-menu-item danger" : "flyout-menu-item";
  const content = (
    <>
      <span className="home-menu-icon">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span>{label}</span>
    </>
  );

  if (action) {
    return (
      <button
        type="button"
        className={className}
        role="menuitem"
        onClick={() => {
          onAction?.(action);
          onClose?.();
        }}
      >
        {content}
      </button>
    );
  }

  return (
    <a className={className} href={href || "/"} role="menuitem" onClick={onClose}>
      {content}
    </a>
  );
}

function HeaderMenuFlyout({ id, groups, onClose, onAction }) {
  return (
    <div id={id} className="header-flyout header-flyout-menu" role="menu" aria-label="Page menu">
      <p className="flyout-label">Pages</p>
      {groups.map((group) => (
        <div key={group.title} className="flyout-group">
          <p className="flyout-label">{group.title}</p>
          <div className="flyout-menu-list">
            {group.items.map((item) => (
              <HeaderFlyoutItem key={item.label} {...item} onClose={onClose} onAction={onAction} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PublicAccountAvatar({ account }) {
  if (account?.authenticated && account.avatar) {
    return <img src={account.avatar} alt="" className="profile-avatar profile-avatar-sm" />;
  }

  if (account?.authenticated) {
    return (
      <span className="profile-avatar profile-avatar-sm profile-avatar-initials" aria-hidden="true">
        <span>{getInitials(account)}</span>
      </span>
    );
  }

  return (
    <span className="profile-menu-icon-shell" aria-hidden="true">
      <User className="h-4 w-4" />
    </span>
  );
}

function ProfileFlyout({ id, account, onClose, onAction, onSignOut }) {
  const menuGroups = account?.authenticated ? PUBLIC_AUTHENTICATED_ACCOUNT_MENU : PUBLIC_GUEST_ACCOUNT_MENU;
  const displayName = account?.displayName || "TALY";
  const accountLine = account?.handle || account?.email || "Sign in to personalize your experience";

  return (
    <div id={id} className="header-flyout header-flyout-profile" role="menu" aria-label={account?.authenticated ? "Profile menu" : "Guest profile menu"}>
      <div className={account?.authenticated ? "profile-flyout-top" : "profile-flyout-top profile-flyout-top-guest"}>
        {account?.authenticated ? (
          <PublicAccountAvatar account={account} />
        ) : (
          <div className="profile-flyout-guest-brand" aria-hidden="true">
            <img src="/brand/taly-wordmark.svg" alt="" className="profile-flyout-guest-wordmark" />
          </div>
        )}
        <div>
          <h3>{account?.authenticated ? displayName : "TALY"}</h3>
          <p>{account?.authenticated ? accountLine : "Sign in to personalize your experience"}</p>
        </div>
      </div>

      {menuGroups.map((group) => (
        <div key={group.title} className="flyout-group">
          <p className="flyout-label">{group.title}</p>
          <div className="flyout-menu-list">
            {group.items.map((item) => (
              <HeaderFlyoutItem key={item.label} {...item} onClose={onClose} onAction={onAction} />
            ))}
          </div>
        </div>
      ))}

      {account?.authenticated ? (
        <div className="flyout-group">
          <HeaderFlyoutItem icon={LogOut} label="Log out" tone="danger" action="sign-out" onClose={onClose} onAction={onSignOut} />
        </div>
      ) : null}
    </div>
  );
}

function SearchFlyout({ id, query, onQueryChange, onSubmit, onClose }) {
  return (
    <div id={id} className="header-flyout header-flyout-menu public-header-search-flyout" role="dialog" aria-label="Search TALY">
      <form className="public-header-search-form" onSubmit={onSubmit}>
        <Search size={17} aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search battles or creators"
          aria-label="Search battles or creators"
          autoFocus
        />
      </form>
      <div className="flyout-menu-list">
        {quickSearchLinks.map((item) => (
          <HeaderFlyoutItem key={item.label} {...item} onClose={onClose} />
        ))}
      </div>
    </div>
  );
}

export default function PublicTalyHeader({
  account = null,
  shellClassName = "public-taly-static-header",
  onSignOut = null,
}) {
  const normalizedAccount = account || { authenticated: false };
  const menuWrapRef = useRef(null);
  const searchWrapRef = useRef(null);
  const profileWrapRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const headerItems = useMemo(
    () => (normalizedAccount.authenticated ? PUBLIC_HEADER_ITEMS_LOGGED_IN : PUBLIC_HEADER_ITEMS_LOGGED_OUT),
    [normalizedAccount.authenticated],
  );

  const closeAll = useCallback(() => {
    setMenuOpen(false);
    setSearchOpen(false);
    setProfileOpen(false);
  }, []);

  const handleAction = useCallback((action) => {
    if (action === "bug-report") {
      void import("./internalDiagnostics").then(({ openBugReportFlow }) => {
        openBugReportFlow({ source: "public-header", context: "TALY public header" });
      }).catch(() => {});
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    closeAll();

    if (typeof onSignOut === "function") {
      await onSignOut();
      return;
    }

    await signOutSupabaseSession();
    if (typeof window !== "undefined") {
      window.location.assign("/auth/signin");
    }
  }, [closeAll, onSignOut]);

  const handleSearchSubmit = useCallback((event) => {
    event.preventDefault();
    const query = searchQuery.trim();
    const target = query ? `/battles?search=${encodeURIComponent(query)}` : "/battles";
    if (typeof window !== "undefined") {
      window.location.assign(target);
    }
  }, [searchQuery]);

  useEffect(() => {
    if (!menuOpen && !searchOpen && !profileOpen) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }

      if (
        menuWrapRef.current?.contains(target) ||
        searchWrapRef.current?.contains(target) ||
        profileWrapRef.current?.contains(target)
      ) {
        return;
      }

      closeAll();
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeAll();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeAll, menuOpen, profileOpen, searchOpen]);

  return (
    <SharedTalyHeader
      shellClassName={shellClassName}
      menuOpen={menuOpen}
      menuControls="public-taly-primary-menu"
      menuWrapRef={menuWrapRef}
      onMenuClick={() => {
        setMenuOpen((value) => !value);
        setSearchOpen(false);
        setProfileOpen(false);
      }}
      menuFlyout={
        menuOpen ? (
          <HeaderMenuFlyout
            id="public-taly-primary-menu"
            groups={PUBLIC_PRIMARY_MENU_GROUPS}
            onClose={closeAll}
            onAction={handleAction}
          />
        ) : null
      }
      searchOpen={searchOpen}
      searchControls="public-taly-search-menu"
      searchWrapRef={searchWrapRef}
      onSearchClick={() => {
        setSearchOpen((value) => !value);
        setMenuOpen(false);
        setProfileOpen(false);
      }}
      searchFlyout={
        searchOpen ? (
          <SearchFlyout
            id="public-taly-search-menu"
            query={searchQuery}
            onQueryChange={setSearchQuery}
            onSubmit={handleSearchSubmit}
            onClose={closeAll}
          />
        ) : null
      }
      onAiClick={() => {
        if (typeof window !== "undefined") {
          window.location.assign("/help");
        }
      }}
      profileOpen={profileOpen}
      profileControls="public-taly-profile-menu"
      profileWrapRef={profileWrapRef}
      profileLabel={normalizedAccount.authenticated ? "Profile" : "Guest menu"}
      onProfileClick={() => {
        setProfileOpen((value) => !value);
        setMenuOpen(false);
        setSearchOpen(false);
      }}
      profileAvatar={<PublicAccountAvatar account={normalizedAccount} />}
      profileFlyout={
        profileOpen ? (
          <ProfileFlyout
            id="public-taly-profile-menu"
            account={normalizedAccount}
            onClose={closeAll}
            onAction={handleAction}
            onSignOut={handleSignOut}
          />
        ) : null
      }
      headerItems={headerItems}
    />
  );
}
