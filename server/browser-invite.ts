import { setTimeout as delay } from "node:timers/promises";

export interface BrowserTab {
  navigate(url: string): Promise<void>;
  evaluate<T>(expression: string): Promise<T>;
}

type Operation = "observe" | "connect" | "send";
interface PageState { url: string; blocked: boolean; pending: boolean; connect: boolean; send: boolean; clicked: boolean }

// Runs only in the browser tab. Exact labels deliberately fail closed when the UI differs.
const inspect = String.raw`(expected, operation) => {
  const url = location.origin + location.pathname.replace(/\/$/, "").toLowerCase();
  const blocked = /^\/(login|uas|checkpoint|authwall|challenge)(\/|$)/i.test(location.pathname) ||
    /unusual activity|temporarily restricted|weekly invitation limit|invitation limit reached|security verification|automated activity detected|verify your identity/i.test(document.body?.innerText || "");
  const visible = element => element.getClientRects().length > 0 && !element.closest('[aria-hidden="true"]');
  const buttons = (area, label) =>
    [...(area?.querySelectorAll('button, [role="button"]') || [])]
      .filter(element => visible(element) && !element.matches(':disabled,[aria-disabled="true"]') && element.innerText.trim() === label);
  const main = document.querySelector("main");
  const card = main?.querySelector("h1")?.closest("section");
  const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(visible);
  const dialog = dialogs.length === 1 ? dialogs[0] : undefined;
  const connect = dialogs.length ? [] : buttons(card, "Connect");
  const send = buttons(dialog, "Send without a note");
  const pending = !!card && [...card.querySelectorAll('button,[role="button"]')]
    .some(element => visible(element) && element.innerText.trim() === "Pending");
  const target = operation === "connect" && connect.length === 1 ? connect[0]
    : operation === "send" && send.length === 1 ? send[0] : undefined;
  const clicked = !!target && url === expected && !blocked && !pending;
  if (clicked) target.click();
  return { url, blocked, pending, connect: connect.length === 1, send: send.length === 1, clicked };
}`;

async function waitFor(tab: BrowserTab, expected: string, ready: (state: PageState) => boolean, check: () => void) {
  for (let i = 0; i < 24; i++) {
    check();
    const state = await tab.evaluate<PageState>(`(${inspect})(${JSON.stringify(expected)}, "observe")`)
      .catch(() => undefined);
    if (state?.blocked) throw new Error("LinkedIn showed a sign-in screen, challenge, warning, or limit. Check the browser.");
    if (state?.url === expected && ready(state)) return state;
    await delay(250);
  }
  throw new Error("The expected LinkedIn page or control did not appear. Check the browser before continuing.");
}

export async function prepareInvitation(tab: BrowserTab, accountUrl: string, targetUrl: string, check: () => void) {
  await tab.navigate("https://www.linkedin.com/in/me/");
  await waitFor(tab, accountUrl, () => true, check);
  check();
  await tab.navigate(targetUrl);
  return waitFor(tab, targetUrl, state => state.pending || state.connect, check);
}

export async function sendInvitation(tab: BrowserTab, targetUrl: string, check: () => void) {
  const click = async (operation: Operation) => {
    check();
    const state = await tab.evaluate<PageState>(`(${inspect})(${JSON.stringify(targetUrl)}, ${JSON.stringify(operation)})`);
    if (!state?.clicked) throw new Error("The expected control changed. Verify the invitation manually.");
  };
  await click("connect");
  const result = await waitFor(tab, targetUrl, state => state.pending || state.send, check);
  if (!result.pending) {
    await click("send");
    await waitFor(tab, targetUrl, state => state.pending, check);
  }
}
