import assert from "node:assert/strict";
import test from "node:test";

const DEBUG = "http://127.0.0.1:9222";
const APP = "http://127.0.0.1:3000/";

async function cdp(ws, method, params = {}, sessionId) {
  const id = (cdp.nextId = (cdp.nextId || 0) + 1);
  ws.send(JSON.stringify({ id, method, params, sessionId }));
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout " + method)), 20000);
    const onMessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id !== id) return;
      clearTimeout(timer);
      ws.removeEventListener("message", onMessage);
      if (msg.error) reject(new Error(method + " " + JSON.stringify(msg.error)));
      else resolve(msg.result);
    };
    ws.addEventListener("message", onMessage);
  });
}

async function evaluate(ws, sessionId, expression) {
  const result = await cdp(ws, "Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

async function waitFor(ws, sessionId, expression, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await evaluate(ws, sessionId, expression)) return true;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  return false;
}

test("leaving the weekly recap by tab switch keeps Log and Splits scrollable", async () => {
  const home = await fetch(APP).catch(() => null);
  assert.ok(home?.ok, "preview server must be running on port 3000");
  const version = await fetch(DEBUG + "/json/version").then((response) => response.json());
  const browserWs = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    browserWs.addEventListener("open", resolve);
    browserWs.addEventListener("error", reject);
  });

  const { targetId } = await cdp(browserWs, "Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp(browserWs, "Target.attachToTarget", { targetId, flatten: true });
  try {
    await cdp(browserWs, "Page.enable", {}, sessionId);
    await cdp(browserWs, "Runtime.enable", {}, sessionId);
    await cdp(
      browserWs,
      "Emulation.setDeviceMetricsOverride",
      { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
      sessionId,
    );
    await cdp(browserWs, "Page.navigate", { url: APP }, sessionId);
    assert.equal(
      await waitFor(browserWs, sessionId, `document.body && !document.querySelector(".launch-splash") && !!document.querySelector(".nav")`),
      true,
    );

    await evaluate(browserWs, sessionId, `document.querySelector(".other-workouts-pill")?.click()`);
    await evaluate(browserWs, sessionId, `[...document.querySelectorAll("button")].find((el) => el.innerText.includes("Chest"))?.click()`);
    await waitFor(browserWs, sessionId, `document.body.innerText.includes("Finish")`);
    await evaluate(browserWs, sessionId, `[...document.querySelectorAll(".exercise-fold")].forEach((el) => el.click())`);
    await evaluate(browserWs, sessionId, `[...document.querySelectorAll(".nav-btn")].find((el) => el.innerText.includes("Progress"))?.click()`);
    assert.equal(await waitFor(browserWs, sessionId, `document.body.innerText.includes("See full recap")`), true);
    await evaluate(browserWs, sessionId, `document.querySelector(".week-recap-entry")?.click()`);
    assert.equal(await waitFor(browserWs, sessionId, `!!document.querySelector(".recap-page")`), true);

    async function assertTabUsable(label) {
      await evaluate(
        browserWs,
        sessionId,
        `[...document.querySelectorAll(".nav-btn")].find((el) => el.innerText.includes(${JSON.stringify(label)}))?.click()`,
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      const state = await evaluate(
        browserWs,
        sessionId,
        `(() => {
          const scroller = document.querySelector("[data-app-scroll]");
          const header = document.querySelector(".topbar");
          const before = scroller.scrollTop;
          scroller.scrollTop = 80;
          return {
            recapOpen: !!document.querySelector(".recap-page"),
            headerVisible: !!header && getComputedStyle(header).display !== "none" && header.getBoundingClientRect().height > 0,
            overflow: getComputedStyle(scroller).overflowY,
            scrolled: scroller.scrollTop > before || scroller.scrollHeight <= scroller.clientHeight,
            scrollHeight: scroller.scrollHeight,
            clientHeight: scroller.clientHeight,
          };
        })()`,
      );
      assert.equal(state.recapOpen, false, label + " still shows the recap");
      assert.equal(state.headerVisible, true, label + " header is hidden");
      assert.equal(state.overflow === "auto" || state.overflow === "scroll", true, label + " scroller is locked");
      if (label === "Log") {
        assert.equal(state.scrollHeight > state.clientHeight, true, "Log is not tall enough to scroll");
        assert.equal(state.scrolled, true, "Log cannot scroll");
      }
    }

    await assertTabUsable("Log");
    await evaluate(browserWs, sessionId, `[...document.querySelectorAll(".nav-btn")].find((el) => el.innerText.includes("Progress"))?.click()`);
    assert.equal(await waitFor(browserWs, sessionId, `document.body.innerText.includes("See full recap") && !document.querySelector(".recap-page")`), true);
    await evaluate(browserWs, sessionId, `document.querySelector(".week-recap-entry")?.click()`);
    assert.equal(await waitFor(browserWs, sessionId, `!!document.querySelector(".recap-page")`), true);
    await assertTabUsable("Splits");

    await evaluate(browserWs, sessionId, `[...document.querySelectorAll(".nav-btn")].find((el) => el.innerText.includes("Progress"))?.click()`);
    assert.equal(await waitFor(browserWs, sessionId, `document.body.innerText.includes("See full recap")`), true);
    await evaluate(browserWs, sessionId, `document.querySelector(".week-recap-entry")?.click()`);
    assert.equal(await waitFor(browserWs, sessionId, `!!document.querySelector(".recap-back")`), true);
    await evaluate(browserWs, sessionId, `document.querySelector(".recap-back")?.click()`);
    assert.equal(await waitFor(browserWs, sessionId, `document.body.innerText.includes("See full recap") && !document.querySelector(".recap-page")`), true);
  } finally {
    await cdp(browserWs, "Target.closeTarget", { targetId });
    browserWs.close();
  }
});
