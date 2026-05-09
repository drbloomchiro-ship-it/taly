# TALY Design System & Component Library

## Overview
TALY is a premium short-form social competition platform. Every page must feel cohesive, polished, and production-ready using our centralized design system.

---

## Core Principles

### Visual Language
- **Foundation**: Black/charcoal (#000000, #0a0a0a, #121212)
- **Primary Accent**: Purple gradient (hsl(270 100% 60%) → hsl(265 89% 62%))
- **Secondary Accent**: Cyan (hsl(177 90% 56%))
- **Premium, restrained use of gradients**—never overly vibrant or excessive

### Typography
- **Headings**: Space Grotesk (font-heading)
  - Sizes: text-2xl, text-3xl (bold/black)
  - Use for: page titles, card titles, CTAs
- **Body**: Inter (font-body)
  - Sizes: text-xs to text-base
  - Use for: descriptions, captions, metadata

### Spacing System (from tailwind)
- `xs` = 4px | `sm` = 8px | `md` = 16px | `lg` = 24px | `xl` = 32px | `2xl` = 40px | `3xl` = 48px
- **Mobile**: max 24px padding (md)
- **Consistent gaps** between elements: always use space scale

### Border Radius
- `sm` = 0.375rem (small elements)
- `md` = 0.75rem (medium)
- `lg` = 1rem (cards)
- `xl` = 1.5rem (larger containers)
- `2xl` = 1.75rem (hero sections)
- `3xl` = 2rem (oversized features)

### Shadows & Depth
- Use `backdrop-blur-md` for glass effects
- `border border-white/10` for subtle definition
- `shadow-lg shadow-primary/30` only for primary CTAs
- Card backgrounds: `bg-card` (hsl(0 0% 7%))
- Secondary: `bg-secondary` (hsl(0 0% 11%))

---

## Reusable Components

### UnifiedVideoPlayer
```jsx
import UnifiedVideoPlayer from "@/components/video/UnifiedVideoPlayer";

<UnifiedVideoPlayer
  videoUrl={videoUrl}
  autoplay={true}
  muted={true}
  onMutedChange={(muted) => console.log(muted)}
/>
```
- Full-screen vertical video
- Progress bar, play/pause, mute toggle
- Auto-hide chrome after 3s, tap to show
- Optimized for TikTok-like UX

### VideoChrome
```jsx
import VideoChrome from "@/components/video/VideoChrome";

<VideoChrome
  video={videoData}
  creator={creatorData}
  liked={isLiked}
  onLike={() => handleLike()}
  onComment={() => handleComment()}
  onShare={() => handleShare()}
  onGift={() => handleGift()}
  showBattle={true}
  battleRound={2}
/>
```
- Creator avatar, name, follow button
- Caption with "see more"
- Right-side action rail (like, comment, share, gift)
- Category/battle badges
- Optimistic updates on all actions

### LoadingState
```jsx
import LoadingState from "@/components/states/LoadingState";

<LoadingState variant="spinner" message="Loading..." />
// or
<LoadingState variant="skeleton" />
```

### EmptyState
```jsx
import EmptyState from "@/components/states/EmptyState";

<EmptyState
  icon={HeartIcon}
  title="No Videos"
  subtitle="Follow creators to see content"
  action={() => navigate("/discover")}
  actionLabel="Explore"
/>
```

---

## Button Hierarchy

### Primary CTA (Most important)
```jsx
className="px-6 py-3 rounded-xl bg-gradient-to-r from-primary to-[#a855f7] text-white font-semibold text-sm hover:opacity-90 transition-opacity active:scale-95"
```
- Used for: Subscribe, Upload, Vote, Send Gift
- Gradient background
- Full opacity on hover, slight scale on tap

### Secondary Button
```jsx
className="px-4 py-2 rounded-xl bg-secondary text-foreground font-semibold text-sm hover:bg-secondary/80 transition-colors"
```
- Used for: Cancel, Skip, Follow (when already following)
- Muted background

### Ghost Button
```jsx
className="px-4 py-2 rounded-xl border border-border/40 text-foreground font-semibold text-sm hover:border-primary/40 transition-colors"
```
- Used for: Optional actions
- Border only, minimal background

### Action Rails (Video side buttons)
```jsx
className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center transition-all"
```
- Icon buttons in vertical stacks
- Count badge below (text-[10px] text-white/70)
- On active: gradient background + border color change

---

## Card Treatments

### Standard Card
```jsx
className="rounded-xl border border-border/40 bg-card p-4 hover:border-primary/30 transition-colors"
```

### Premium Card (Hover animation)
```jsx
className="rounded-2xl border border-border/40 bg-card p-5 hover:scale-[1.02] hover:border-primary/30 transition-all"
```
- Used for: battle cards, creator cards, featured content

### Glass Card (Semi-transparent overlay)
```jsx
className="rounded-xl bg-black/40 backdrop-blur-sm border border-white/10 p-3"
```
- Used for: captions, metadata on video
- Always has backdrop blur + white border with low opacity

---

## Animations & Transitions

### Standard Transition
```jsx
className="transition-all duration-200"
```

### Smooth Fade-In (Framer Motion)
```jsx
initial={{ opacity: 0, y: 10 }}
animate={{ opacity: 1, y: 0 }}
transition={{ duration: 0.3 }}
```

### Hover Scale
```jsx
whileHover={{ scale: 1.05 }}
whileTap={{ scale: 0.95 }}
```

### Loading Spinner
```jsx
animate={{ rotate: 360 }}
transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
```

### Action Confirmation (Double Tap Like)
```jsx
whileScale={liked ? [1, 1.3, 1] : 1}
```

---

## Mobile Responsiveness

### Max Width Pattern
```jsx
<div className="max-w-2xl mx-auto px-4 py-6">
  {/* content */}
</div>
```
- Mobile: full width with 16px padding (px-4)
- Desktop: centered, max-width 2xl (672px)

### Grid Patterns
```jsx
// Video grid
className="grid grid-cols-2 sm:grid-cols-3 gap-3"

// Feature grid
className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
```

### Responsive Text
```jsx
className="text-xl sm:text-2xl md:text-3xl"
```

### Responsive Spacing
```jsx
className="px-4 py-6 sm:px-6 sm:py-8 md:px-8"
```

---

## Loading States

### Skeleton Loader
```jsx
<motion.div
  animate={{ opacity: [0.5, 1, 0.5] }}
  transition={{ duration: 2, repeat: Infinity }}
  className="h-20 rounded-xl bg-secondary/50"
/>
```

### Spinner
```jsx
<motion.div animate={{ rotate: 360 }} transition={{ duration: 2, repeat: Infinity }}>
  <Loader2 className="w-6 h-6 text-primary" />
</motion.div>
```

---

## Empty States

### Pattern
```jsx
<div className="flex flex-col items-center justify-center py-16 bg-card rounded-2xl border border-border/40">
  <Icon className="w-16 h-16 text-muted-foreground/30 mb-4" />
  <h3 className="font-heading font-bold text-lg mb-1">Title</h3>
  <p className="text-sm text-muted-foreground mb-4">Description</p>
  {action && <PrimaryButton>{actionLabel}</PrimaryButton>}
</div>
```

---

## Error States

### Error Message
```jsx
<div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 flex items-start gap-2">
  <AlertCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
  <p className="text-xs text-destructive">Error message here</p>
</div>
```

### Retry Button
```jsx
<button className="px-4 py-2 rounded-xl border border-destructive/40 text-destructive font-semibold text-sm hover:bg-destructive/10 transition-colors">
  Try Again
</button>
```

---

## Tab Patterns

### Pill Tabs
```jsx
<div className="flex gap-2 bg-secondary/60 p-1 rounded-2xl">
  {tabs.map((tab) => (
    <button
      className={`flex-1 px-4 py-2 rounded-xl font-semibold text-sm transition-all ${
        active === tab.id
          ? "bg-primary text-white"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {tab.label}
    </button>
  ))}
</div>
```

---

## Category Chips

```jsx
{TALY.categories[category] && (
  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary text-[11px] font-semibold text-white">
    {TALY.categories[category].emoji} {TALY.categories[category].label}
  </span>
)}
```

---

## Imports & Setup

### Always import design tokens
```jsx
import { TALY, buttonBase, cardBase, inputBase, badgeBase } from "@/lib/designTokens";
```

### Always import animation library
```jsx
import { motion, AnimatePresence } from "framer-motion";
```

### Always import shadcn/ui components
```jsx
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
```

---

## Build Order (Priority)

1. ✅ Core reusable systems (UnifiedVideoPlayer, VideoChrome, LoadingState, EmptyState)
2. ✅ Home / For You / Following feed
3. 🔲 Discover & Search
4. 🔲 Competition Hub & Battle Details
5. 🔲 Create / Upload flow
6. 🔲 Profile pages
7. 🔲 Inbox / Notifications
8. 🔲 Wallet / Earnings / Premium
9. 🔲 Settings / Help / Static pages

---

## Checklist for Every Page

- [ ] Dark luxury black/charcoal foundation
- [ ] Purple accent used sparingly & premium
- [ ] Consistent spacing (all padding/gaps on space scale)
- [ ] Smooth transitions (duration-200, ease-out)
- [ ] Loading state (spinner or skeleton)
- [ ] Empty state (with icon + title + action)
- [ ] Error handling (visible error message + retry)
- [ ] Mobile responsive (px-4 on mobile, max-w-2xl centered)
- [ ] Consistent typography (Space Grotesk headings, Inter body)
- [ ] Hover/tap states on all interactive elements
- [ ] Accessibility (proper aria labels, semantic HTML)

---

## Common Gotchas

❌ **Don't**:
- Use pure white text (#ffffff) — use white/80 or white/90 for softer look
- Create unique button styles — use primary, secondary, ghost system
- Hardcode spacing — use TALY space scale
- Add gradients to every element — reserve for primary CTAs and accents
- Use more than 2 gradient colors — keep it simple
- Animate everything — reserve motion for key interactions

✅ **Do**:
- Use `bg-card` for card backgrounds
- Use `text-muted-foreground` for secondary text
- Use `transition-all duration-200` for smooth interactions
- Use `rounded-xl` for standard cards (not rounded-lg or rounded-2xl)
- Use `border border-white/10` for glass effects
- Use `hover:opacity-90` or `hover:bg-secondary/80` for interactive states
- Preload images/videos for performance
- Use optimistic updates for all user actions

---

## File References

- Design tokens: `/lib/designTokens.js`
- Video player: `/components/video/UnifiedVideoPlayer.jsx`
- Video chrome: `/components/video/VideoChrome.jsx`
- Loading states: `/components/states/LoadingState.jsx`
- Empty states: `/components/states/EmptyState.jsx`
- Home feed: `/pages/Home.jsx