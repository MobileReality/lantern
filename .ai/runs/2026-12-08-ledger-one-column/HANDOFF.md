# Handoff

Done; review round 2 merge-with-followups, BLOCKING 0.

Non-blocking follow-ups (reviewer):
- Re-opening a cached diff shows no expand animation: showDiff repaints twice in one tick.
- hideDiff restores focus 200-260 ms late and can pull it back from elsewhere.
- motionAllowed duplicates lanternmove's motionOn (that one needs Element.animate, absent in jsdom).
- Disabled Expand button still brightens on hover; lanternledgerdelta builds nodes without the local el helper.
