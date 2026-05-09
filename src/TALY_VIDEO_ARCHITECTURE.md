# TALY Video Architecture Refactor

## Overview
Complete restructuring to make **Videos the source of truth** while keeping **Matchups lean**.

## Entity Changes

### Video Entity (Source of Truth)
- **video_url**: MP4/WebM only (enforced)
- **thumbnail_url**: Auto-generated from first frame if empty
- **creator_name, creator_email, creator_username**
- **likes, comments_count, share_count, save_count, view_count**
- **category, title, description**
- **status**: draft, processing, pending_review, approved, rejected, hidden, archived
- **visibility**: public, private, unlisted, archived

**NO CHANGES**: Existing Video fields remain intact for compatibility.

### Matchup Entity (References Only)
**REMOVED (Duplication):**
- ~~video_a_url, video_a_title, video_a_thumbnail, video_a_creator, video_a_creator_email~~
- ~~video_b_url, video_b_title, video_b_thumbnail, video_b_creator, video_b_creator_email~~

**KEPT (References + Stats):**
- video_a_id, video_b_id (references only)
- video_a_votes, video_b_votes, total_votes
- status, round_number, round_label, position
- is_featured, is_live, is_hidden, view_count
- start_date, end_date, completed_at
- winner_side, winner_video_id

## Components

### TalyVideoRenderer
**Path**: `components/video/TalyVideoRenderer.jsx`

Single, unified video player for all TALY video rendering:
- Auto-plays when mounted (muted)
- User can toggle mute/unmute via tap
- Loops seamlessly
- Blocks `.mov` files (unsupported)
- Graceful error handling
- Independent mute state per instance

**Usage:**
```jsx
<TalyVideoRenderer 
  video={videoEntity}
  showMuteToggle={true}
  onMuteChange={(muted) => console.log(muted)}
/>
```

### PremiumBattleCardRefactored
**Path**: `components/PremiumBattleCardRefactored.jsx`

Battle card renderer for Home/Discover/Battles pages:
1. Accept `matchup` prop
2. Fetch Video A + B via `base44.entities.Video.get()`
3. Render using TalyVideoRenderer
4. Display vote counts + vote bar
5. Show winner badge if completed

### FeaturedBattleStripRefactored
**Path**: `components/FeaturedBattleStripRefactored.jsx`

Featured battle hero strip (top of Home):
1. Accept `matchup` prop
2. Fetch Video A + B
3. Render full-width featured layout using TalyVideoRenderer
4. Side-by-side 9:16 videos with vote bar

## Video URL Rules

### Do NOT Transform URLs
- Store `video_url` exactly as uploaded
- No URL rewriting to `media.base44.com`
- No CDN path modifications

### Supported Formats
- `.mp4` ✓
- `.webm` ✓
- `.mov` ✗ (blocked — QuickTime not cross-browser)

### Thumbnail Auto-Generation
If `thumbnail_url` is empty:
- Platform auto-generates from first frame on upload
- If still empty at render time, show placeholder

## Rendering Pipeline

### Battle Detail Flow
1. Load Matchup record
2. Fetch Video A + B via Entity API
3. Pass video data to TalyVideoRenderer
4. Render with independent mute states

### Volume Control
- Each video has independent mute state
- Tap video to toggle mute/unmute
- Preference stored in sessionStorage (optional)
- No shared mute state across battle

## Backwards Compatibility

### Old Matchup Data
Existing records with old fields (`video_a_url`, `video_a_creator`, etc.):
- Component ignores them
- New components only use `video_a_id` + fetched Video entity
- Old data can be cleaned up in batch migration

### Migration Path
```javascript
// Old: Matchup had duplicated video data
matchup.video_a_url = "..."
matchup.video_a_creator = "..."

// New: Fetch from Video entity
const videoA = await base44.entities.Video.get(matchup.video_a_id)
// Use videoA.video_url, videoA.creator_name, etc.
```

## Stability Guarantees

### Autoplay
- No `autoPlay` attribute (JS-controlled only)
- No race between browser autoplay and JS play() calls
- One IntersectionObserver per component (no shared state)
- Mute toggle cannot interrupt autoplay

### URL Delivery
- Direct file URLs (no transformation)
- Original uploaded format preserved
- SSL/HTTPS enforced via sanitizeUrl()
- No media.base44.com redirection in app code

### Looping
- `loop` attribute on `<video>`
- `onEnded` handler for seamless restart
- Independent loop per video instance

## Next Steps

1. **Update Home page** to use `PremiumBattleCardRefactored` instead of old `PremiumBattleCard`
2. **Update Battles page** similarly
3. **Update Discover** featured section to use `FeaturedBattleStripRefactored`
4. **Seed first dancing video batch** with MP4 format
5. **Monitor logs** for video load/playback errors
6. **Clean up old duplication fields** in Matchup (non-breaking)

## Testing Checklist

- [ ] Videos autoplay when visible
- [ ] Mute toggle works independently per video
- [ ] No "play() interrupted by pause()" errors
- [ ] Videos loop seamlessly
- [ ] Thumbnails display or auto-generate
- [ ] .mov files blocked with error message
- [ ] Broken videos fail gracefully (no crash)
- [ ] Vote counts update correctly
- [ ] Winner badge displays on completed battles