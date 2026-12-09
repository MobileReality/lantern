# Plan

Make a record's `.facts` follow it in lantern-sync: mirror, carry and `facts` copy it (and drop a stale copy), `dismiss` and adoption delete it.

1. sync.mjs: helpers siblingFactsRel, copyFacts, removeFacts; call them from mirrorRecord, cmdCarry, cmdDismiss, adoption, cmdFacts.
2. selftest.mjs: dismiss test, local-record mirror/carry test.
3. Verify: typecheck, lint, test, selftest.
