import assert from "node:assert/strict";
import test from "node:test";

import {
  buildFallbackShareLinks,
  buildNativeShareData,
  buildVideoSharePayload,
} from "./videoShare.js";

test("battle share payload keeps the URL out of native message text", () => {
  const payload = buildVideoSharePayload({
    mediaId: "queue-match-123-A-media",
    battleId: "queue-match-123",
    side: "A",
    battleTitle: "Dance battle",
    videoTitle: "@amberb uploaded this battle clip.",
    creatorHandle: "@dancealpha",
    creatorName: "Dance Alpha",
  });

  assert.equal(payload.url, "https://www.talyvote.com/battles/queue-match-123?side=A");
  assert.equal(payload.displayUrl, "talyvote.com");
  assert.equal(payload.text, "Watch this battle on TALY: @amberb uploaded this battle clip by @dancealpha.");
  assert.equal(payload.text.includes("http"), false);
});

test("challenge shares attach a route URL separately from message copy", () => {
  const payload = buildVideoSharePayload({
    mediaId: "battle-abc-B-media",
    battleId: "battle-abc",
    side: "B",
    battleTitle: "Skate battle",
    creatorHandle: "skater",
    creatorName: "Skater One",
    variant: "challenge",
  });

  assert.equal(payload.url, "https://www.talyvote.com/battles/battle-abc?side=B&variant=challenge&challenger=Skater+One");
  assert.equal(payload.text, "I challenged you to this TALY battle: Skate battle featuring @skater. Vote and see who wins.");
  assert.equal(payload.text.includes("http"), false);
});

test("fallback social links still carry the URL for platforms that need it", () => {
  const payload = buildVideoSharePayload({
    mediaId: "battle-xyz-A-media",
    battleId: "battle-xyz",
    side: "A",
    battleTitle: "Freestyle battle",
  });
  const links = buildFallbackShareLinks(payload);
  const xUrl = new URL(links.x);
  const whatsappUrl = new URL(links.whatsapp);

  assert.equal(xUrl.searchParams.get("text"), payload.text);
  assert.equal(xUrl.searchParams.get("url"), payload.url);
  assert.equal(whatsappUrl.searchParams.get("text"), `${payload.text} ${payload.url}`);
});

test("native share data strips duplicated URLs from legacy payloads", () => {
  const nativeShareData = buildNativeShareData({
    title: "TALY",
    text: "Watch this battle https://www.talyvote.com/battles/battle-1?side=A",
    url: "https://www.talyvote.com/battles/battle-1?side=A",
  });

  assert.deepEqual(nativeShareData, {
    title: "TALY",
    text: "Watch this battle",
    url: "https://www.talyvote.com/battles/battle-1?side=A",
  });
});
