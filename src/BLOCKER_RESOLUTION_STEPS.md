# BLOCKER RESOLUTION — Immediate Action Steps

## STATUS: CRITICAL BLOCKERS REMAIN UNRESOLVED

All 4 blockers require direct action. Automated UI fixes alone will NOT resolve these.

---

## BLOCKER 1 — INVALID VIDEO IDS (CRITICAL)

**Evidence**: Network tab shows requests for:
- `tbd_a_002`, `tbd_b_002`, etc. → **404 Not Found**
- `vid_1`, `vid_2`, etc. → **404 Not Found**
- Legacy MongoDB IDs like `69d24ce24767c3e2bbfa020a` → **404 Not Found**

**Root cause**: Matchup records in the database reference Video IDs that don't exist or are placeholder strings.

### IMMEDIATE ACTION REQUIRED

**Step 1: Run the aggressive cleanup function**
```
Go to: Dashboard > Code > Functions > aggressiveCleanupInvalidMatchups
Click "Test"
Run the function (no parameters needed)
```

Expected output:
```json
{
  "status": "success",
  "total_matchups_scanned": 150,
  "deleted": N,
  "message": "Deleted N matchups with invalid/missing videos"
}
```

**Step 2: Verify cleanup**
- Wait 2-3 seconds for database to sync
- Refresh Home page in browser
- Open Network tab (F12)
- Look for requests to Video IDs: **SHOULD BE ZERO** for tbd_*, vid_*, or old MongoDB IDs

**Step 3: If cleanup doesn't work**
- Check if function ran successfully (check return JSON)
- If errors listed: contact Base44 support with error message
- If no errors but bad IDs still appear: **new matchups are being created with invalid IDs somewhere** → find and fix the source

### ACCEPTANCE CRITERIA FOR BLOCKER 1
- [ ] Run aggressiveCleanupInvalidMatchups — check return status
- [ ] Refresh Home page
- [ ] Network tab shows ZERO requests for tbd_*, vid_*, or legacy IDs
- [ ] Featured battle renders with valid Video ID only
- [ ] Console shows: `[HOME] Valid battles: X / Y` where X > 0

---

## BLOCKER 2 — MEDIA DELIVERY / SSL (CRITICAL)

**Evidence**: Network tab shows:
- `.mp4` files → `net::ERR_SSL_PROTOCOL_ERROR`
- `.jpg` thumbnails → `net::ERR_SSL_PROTOCOL_ERROR`
- Requests go to media.base44.com or similar CDN

**Root cause**: Base44's media delivery CDN or SSL configuration is broken. This is **NOT** a frontend code issue.

### IMMEDIATE ACTION REQUIRED

**Step 1: Verify SSL error exists**
- Open Home page
- Open Network tab (F12)
- Wait for videos to load
- Look for any request with:
  - Red X (failed)
  - Status shows SSL/protocol error
  - URL contains `.mp4`, `.mov`, `.jpg`, `.jpeg`

**Step 2: Document the exact error**
- Right-click the failed request
- Copy full URL
- Note the exact error message (e.g., `net::ERR_SSL_PROTOCOL_ERROR`)

**Step 3: Test the media URL directly**
- Open a new browser tab
- Paste the video/image URL
- Check if it loads or shows SSL error

**Step 4: Check Base44 status**
- Go to Dashboard > Status/Help
- Check if media delivery is operational
- If down: wait for platform team to fix
- If up: proceed to Step 5

**Step 5: Contact Base44 support**
- Provide:
  - Screenshot of Network tab with failed requests
  - The exact media URL
  - The exact SSL error message
  - Confirmation that multiple videos fail (not just one)

### ACCEPTANCE CRITERIA FOR BLOCKER 2
- [ ] Verify SSL error exists in Network tab (or confirm media DOES load without error)
- [ ] Test 2-3 real uploaded video URLs directly in new tabs
- [ ] If SSL error: document and escalate to Base44
- [ ] If no error: media is working — update this checklist
- [ ] Featured battle video loads without SSL error
- [ ] Thumbnails load without SSL error

---

## BLOCKER 3 — AUTOPLAY RACE (COMPLEX)

**Evidence**: Browser console shows:
- `The play() request was interrupted by a call to pause()`
- Happens during scroll, route changes, or visibility changes

**Root cause**: Multiple places calling pause() while play() is in progress:
1. IntersectionObserver (visibility change)
2. Unmount cleanup
3. Effect reruns
4. Parent component rerenders

### IMMEDIATE ACTION REQUIRED

**Step 1: Verify the issue exists**
- Open Home page
- Open Console (F12)
- Scroll down slowly, watching console
- If you see `interrupted by pause` warnings: **blocker is active**

**Step 2: Identify which video causes it**
- When warning appears, note which video ID is logged
- Check if it's a visible video or off-screen video

**Step 3: Patch TalyVideoRenderer (if not already done)**
- The current code already has defenses:
  - `playAttemptedRef` prevents double-play
  - Waits for `loadedmetadata` before play
  - Checks `mounted` before accessing DOM
  - Resets on error to allow retry

**Step 4: If warnings still appear**
- Check if IntersectionObserver is being added twice
- Check if parent components are rerendering during playback
- Verify no visibility toggles are calling pause() directly
- Check if route changes are unmounting videos mid-play

### ACCEPTANCE CRITERIA FOR BLOCKER 3
- [ ] Open Home page and scroll
- [ ] Console shows ZERO `interrupted by pause` warnings in normal use
- [ ] Visible videos autoplay muted and loop
- [ ] Videos pause when scrolled off-screen
- [ ] Videos resume when scrolled back into view (no race condition)

---

## BLOCKER 4 — HOME.JSX MUST COMPILE CLEANLY (RESOLVED?)

**Current status**: Home.jsx structure looks clean (verified via file read).
- ✅ useEffect is properly closed
- ✅ Early returns are outside useEffect
- ✅ All imports are present
- ✅ No syntax errors detected

**Remaining checks**:
- Does Home.jsx compile without 500 error?
- Does preview load cleanly?

### IMMEDIATE ACTION REQUIRED

**Step 1: Check build output**
- Go to Dashboard > Code > Build
- Look for errors mentioning "Home.jsx"
- If none found: **Step 2**
- If errors found: contact support with error message

**Step 2: Refresh preview page**
- Click "Refresh" or reload browser tab
- Check Network tab > HTML response code
- Should be 200 (not 500)

**Step 3: Check console**
- Open Console (F12)
- Look for red X errors at top of page
- Should show clean load with no exceptions

**Step 4: Verify validation function exists**
- Home.jsx imports: `import { validateMatchupHasValidVideos } from "@/utils/validateMatchupIntegrity";`
- File should exist: `/src/utils/validateMatchupIntegrity.js`
- If missing: create it manually

### ACCEPTANCE CRITERIA FOR BLOCKER 4
- [ ] Home.jsx compiles without build errors
- [ ] Preview page loads with 200 status code (not 500)
- [ ] Console shows no red X errors or exceptions
- [ ] Console shows: `[HOME] Validating X matchups...` message
- [ ] Console shows: `[HOME] Valid battles: Y / X` message

---

## FINAL VERIFICATION CHECKLIST

Only when ALL of the below are ✅ are the blockers resolved:

### BLOCKER 1 CHECKS
- [ ] `aggressiveCleanupInvalidMatchups()` executed successfully
- [ ] Network tab shows ZERO requests for tbd_* IDs
- [ ] Network tab shows ZERO requests for vid_* IDs
- [ ] Network tab shows ZERO requests for legacy deleted IDs

### BLOCKER 2 CHECKS
- [ ] No `net::ERR_SSL_PROTOCOL_ERROR` in Network tab for media files
- OR
- [ ] SSL error confirmed + documented + escalated to Base44

### BLOCKER 3 CHECKS
- [ ] Console shows ZERO `interrupted by pause` warnings during normal scroll
- [ ] Videos autoplay muted when visible
- [ ] Videos loop without pausing

### BLOCKER 4 CHECKS
- [ ] Home.jsx compiles without 500 errors
- [ ] Preview page loads cleanly
- [ ] Console shows `[HOME] Valid battles:` message

---

## IF BLOCKERS REMAIN AFTER THIS PROCESS

If any blocker is still failing:

1. **BLOCKER 1** (invalid IDs):
   - Run cleanup again, capture full JSON response
   - Check if new matchups are being created with bad IDs
   - Look for any batch insert/seed function adding placeholder IDs

2. **BLOCKER 2** (SSL):
   - Test media URLs in incognito mode (no extensions)
   - Test from different network/device
   - Check if only certain video files fail or all of them
   - Contact Base44 media delivery team

3. **BLOCKER 3** (autoplay race):
   - Add additional guards to pause() calls
   - Add visibility observer to prevent play() during off-screen
   - Use AbortController to cancel stale effects

4. **BLOCKER 4** (Home.jsx compile):
   - Clear browser cache completely
   - Rebuild dashboard project
   - Check if validateMatchupIntegrity.js exists and has correct export

---

## TIMELINE FOR RESOLUTION

- **Now**: Run cleanup, verify results
- **+2 min**: Refresh preview, check Network tab
- **+5 min**: Verify all 4 acceptance criteria
- **+15 min**: If any fail, proceed to troubleshooting steps above

**DO NOT** move forward with other features until all 4 blockers are resolved.