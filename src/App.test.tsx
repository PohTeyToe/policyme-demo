// @vitest-environment jsdom
// The broker flow through the real UI, on the real exported data: open a certificate, see the conflict,
// fix the value, watch the live checks clear it, undo. Plus navigation, history and keyboard.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import App from "./App";
import { vinCheckOk } from "./lib/checks";
import { REPO } from "./links";
import { makeStore } from "./store";

// The same JSON files the site fetches at /data/*.json.
const files = import.meta.glob("../public/data/*.json", { eager: true, import: "default" });
let failing = new Set<string>();
const scrolled: Element[] = [];

// Most tests check the settled screen, so they ask for reduced motion and the read lands at once.
// The playback has its own tests below, with motion on.
let reduce = true;
beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = () => {}; // jsdom has no layout
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
  vi.stubGlobal("fetch", async (url: string) => {
    const body = files[`../public${url}`];
    return body && !failing.has(url) ? { ok: true, status: 200, json: async () => body } : { ok: false, status: 404 };
  });
});
afterEach(() => { cleanup(); failing = new Set(); scrolled.length = 0; reduce = true; vi.useRealTimers(); });

function open(hash: string) {
  window.history.replaceState(null, "", hash || window.location.pathname);
  return render(<Provider store={makeStore()}><App /></Provider>);
}
const row = async (label: string) => (await screen.findByText(label)).closest("li") as HTMLElement;
const status = () => document.querySelector(".status")!.textContent!;
const MRAC = "Auto 1: Increased medical, rehab and attendant care";
async function fillMracLimit() {
  const m = await row(MRAC);
  expect(within(m).getByText("Missing from the read.")).toBeTruthy();
  fireEvent.click(within(m).getByRole("button", { name: new RegExp(MRAC) }));
  fireEvent.click(within(m).getByRole("button", { name: "Edit as the broker" }));
  const limit = within(m).getByLabelText("Correct limit") as HTMLInputElement;
  const premium = within(m).getByLabelText("Correct premium") as HTMLInputElement;
  expect([limit.value, premium.value]).toEqual(["", "57"]);
  fireEvent.change(limit, { target: { value: "130,000" } });
  fireEvent.click(within(m).getByRole("button", { name: "Save and re-check" }));
  const done = await row(MRAC);
  expect(within(done).getByText("Broker edit")).toBeTruthy();
  expect(within(done).getByText(/limit \$130,000, premium \$57/)).toBeTruthy();
}

describe("workbench", () => {
  it("fixing C04's VIN and its blank limit clears the conflict, and undo brings it back", async () => {
    open("#/C04");
    const vin = await row("Auto 1: VIN");
    expect(within(vin).getByText("Conflict")).toBeTruthy();
    expect(within(vin).getByText("VIN check digit.")).toBeTruthy();
    expect(screen.getByText("Conflict", { selector: ".status strong" })).toBeTruthy();

    fireEvent.click(within(vin).getByRole("button", { name: /Auto 1: VIN/ }));
    expect(within(vin).getByText(/Source line, page 1/)).toBeTruthy();
    // The visitor is told the right VIN; it isn't only in this test.
    const fixed = within(vin).getByText(/^1FTFW1E\w+$/, { selector: "code" }).textContent!;
    expect(vinCheckOk(fixed)).toBe(true);
    fireEvent.click(within(vin).getByRole("button", { name: "Edit as the broker" }));
    fireEvent.change(within(vin).getByLabelText(/Correct vin/i), { target: { value: fixed } });
    fireEvent.click(within(vin).getByRole("button", { name: "Save and re-check" }));

    const after = await row("Auto 1: VIN");
    expect(within(after).getByText("Broker edit")).toBeTruthy();
    expect(within(after).getByText(fixed)).toBeTruthy();
    expect(within(after).queryAllByText(/check digit/i)).toHaveLength(0);

    // Run 1 also left the bought $130,000 limit blank. The limit has its own control, apart from the premium.
    expect(screen.getByText("Conflict", { selector: ".status strong" })).toBeTruthy();
    await fillMracLimit();
    expect(screen.queryByText("Conflict", { selector: ".status strong" })).toBeNull();

    const v2 = await row("Auto 1: VIN");
    fireEvent.click(within(v2).getByRole("button", { name: /Auto 1: VIN/ }));
    fireEvent.click(within(v2).getByRole("button", { name: "Undo edit" }));
    expect(within(await row("Auto 1: VIN")).getByText("Conflict")).toBeTruthy();
  });

  it("C03's Same coverage lists the $600 increase as bought, with no contradiction", async () => {
    open("#/C03/spec");
    expect(await screen.findByText("This certificate predates July 1, 2026")).toBeTruthy();
    expect(screen.getByText(/also bought an increase, up to \$600 a week/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Income replacement" })).toBeTruthy();
    expect(screen.queryByText(/None\. This policy bought no optional/)).toBeNull();
  });

  it("the AGCO check flags a licence that doesn't match the birth date", async () => {
    open("#/C01/ask");
    const lic = (await screen.findAllByLabelText("Licence number"))[0];
    const dob = screen.getAllByLabelText("Date of birth")[0];
    fireEvent.change(dob, { target: { value: "1988-04-17" } });
    fireEvent.change(lic, { target: { value: "Z1234-56789-01234" } });
    expect(await screen.findByText(/first letter|last name/i)).toBeTruthy();
  });

  it("a date typed as the certificate prints it saves cleanly; words are refused", async () => {
    open("#/C01");
    const exp = await row("Expiry date");
    const before = status();
    fireEvent.click(within(exp).getByRole("button", { name: /Expiry date/ }));
    fireEvent.click(within(exp).getByRole("button", { name: "Edit as the broker" }));
    const input = within(exp).getByLabelText(/Correct expiry date/i);
    fireEvent.change(input, { target: { value: "next tuesday" } });
    fireEvent.click(within(exp).getByRole("button", { name: "Save and re-check" }));
    expect(within(exp).getByRole("alert").textContent).toMatch(/YYYY-MM-DD/);
    expect(status()).toBe(before);

    const value = within(exp).getByText(/^\d{4}\/\d{2}\/\d{2}$/, { selector: ".frow-value" }).textContent!;
    fireEvent.change(input, { target: { value } });
    fireEvent.click(within(exp).getByRole("button", { name: "Save and re-check" }));
    expect(within(await row("Expiry date")).getByText("Broker edit")).toBeTruthy();
    expect(screen.queryByText(/not dates/)).toBeNull();
    expect(status()).toBe(before);
  });

  it("Escape closes the edit form and puts focus back on its button", async () => {
    open("#/C04");
    const vin = await row("Auto 1: VIN");
    fireEvent.click(within(vin).getByRole("button", { name: /Auto 1: VIN/ }));
    fireEvent.click(within(vin).getByRole("button", { name: "Edit as the broker" }));
    fireEvent.keyDown(within(vin).getByLabelText(/Correct vin/i), { key: "Escape" });
    expect(within(vin).queryByLabelText(/Correct vin/i)).toBeNull();
    expect(document.activeElement).toBe(within(vin).getByRole("button", { name: "Edit as the broker" }));
  });

  it("C06 flags the instructions in Remarks once, as one value to confirm", async () => {
    open("#/C06");
    const rem = await row("Remarks");
    expect(within(rem).getAllByText(/\.$/, { selector: ".finding strong" })).toHaveLength(1);
    expect(within(rem).getByText("Instructions in text.")).toBeTruthy();
    expect(status()).toMatch(/0 values in conflict, 1 to confirm/);
    expect(document.querySelectorAll(".frow .chip-confirm")).toHaveLength(1);
  });

  it("a draft opened on one certificate never saves into another (Codex 1)", async () => {
    open("#/C04");
    const vin = await row("Auto 1: VIN");
    const c04 = within(vin).getByText(/^\w{17}$/, { selector: ".frow-value" }).textContent!;
    fireEvent.click(within(vin).getByRole("button", { name: /Auto 1: VIN/ }));
    fireEvent.click(within(vin).getByRole("button", { name: "Edit as the broker" }));
    fireEvent.change(within(vin).getByLabelText(/Correct vin/i), { target: { value: "C04DRAFTC04DRAFT0" } });
    fireEvent.click(screen.getByRole("button", { name: /C01/ }));
    const c01row = await row("Auto 1: VIN");
    await waitFor(() => expect(within(c01row).getByText(/^\w{17}$/, { selector: ".frow-value" }).textContent).not.toBe(c04));
    const c01 = within(c01row).getByText(/^\w{17}$/, { selector: ".frow-value" }).textContent!;
    fireEvent.click(within(c01row).getByRole("button", { name: /Auto 1: VIN/ }));
    fireEvent.click(within(c01row).getByRole("button", { name: "Edit as the broker" }));
    expect((within(c01row).getByLabelText(/Correct vin/i) as HTMLInputElement).value).toBe(c01);
    fireEvent.click(within(c01row).getByRole("button", { name: "Save and re-check" }));
    expect(within(await row("Auto 1: VIN")).getByText(c01, { selector: ".frow-value" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /C04/ }));
    const back = await row("Auto 1: VIN");
    await waitFor(() => expect(within(back).getByText(c04, { selector: ".frow-value" })).toBeTruthy());
    expect(within(back).queryByText("Broker edit")).toBeNull();
  });

  it("a bad value is refused on its own input, and nothing is worked out from it (Codex 7)", async () => {
    open("#/C01/oaf");
    const conv = await row("Driver 1: serious / major / minor");
    fireEvent.click(within(conv).getByRole("button", { name: /Driver 1: serious/ }));
    fireEvent.click(within(conv).getByRole("button", { name: "Edit as the broker" }));
    const major = within(conv).getByLabelText("Correct major");
    fireEvent.change(major, { target: { value: "two" } });
    fireEvent.click(within(conv).getByRole("button", { name: "Save and re-check" }));
    const alert = within(conv).getByRole("alert");
    expect(major.getAttribute("aria-invalid")).toBe("true");
    expect(major.getAttribute("aria-describedby")).toBe(alert.id);
    expect(within(conv).getByLabelText("Correct minor").getAttribute("aria-invalid")).toBeNull();

    const exp = await row("Expiry date");
    const period = () => document.querySelector('[aria-labelledby="sec-s2"]')!.textContent;
    const start = period();
    fireEvent.click(within(exp).getByRole("button", { name: /Expiry date/ }));
    fireEvent.click(within(exp).getByRole("button", { name: "Edit as the broker" }));
    fireEvent.change(within(exp).getByLabelText(/Correct expiry date/i), { target: { value: "zzz" } });
    fireEvent.click(within(exp).getByRole("button", { name: "Save and re-check" }));
    expect(within(exp).getByRole("alert").textContent).toMatch(/YYYY-MM-DD/);
    expect(period()).toBe(start);
  });

  it("the list badge follows the saved edits after leaving the certificate (Codex 10)", async () => {
    open("#/C04");
    const vin = await row("Auto 1: VIN");
    const fixed = within(vin).getByText(/^1FTFW1E\w+$/, { selector: "code" }).textContent!;
    fireEvent.click(within(vin).getByRole("button", { name: /Auto 1: VIN/ }));
    fireEvent.click(within(vin).getByRole("button", { name: "Edit as the broker" }));
    fireEvent.change(within(vin).getByLabelText(/Correct vin/i), { target: { value: fixed } });
    fireEvent.click(within(vin).getByRole("button", { name: "Save and re-check" }));
    await fillMracLimit();
    fireEvent.click(screen.getByRole("button", { name: /C01/ }));
    await row("Auto 1: VIN");
    const c04 = screen.getByRole("button", { name: /C04/ });
    await waitFor(() => expect(within(c04).getByText("Clean read")).toBeTruthy());
  });
});

describe("navigation", () => {
  it("Back walks through views inside the site", async () => {
    open("#/C05");
    await row("Auto 1: VIN");
    fireEvent.click(screen.getByRole("link", { name: "Results" }));
    expect(await screen.findByRole("heading", { name: "Results" })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "How it works" }));
    expect(await screen.findByRole("heading", { name: "How it works" })).toBeTruthy();
    expect(window.location.hash).toBe("#/how");
    act(() => window.history.back());
    expect(await screen.findByRole("heading", { name: "Results" })).toBeTruthy();
    act(() => window.history.back());
    await waitFor(() => expect(window.location.hash).toBe("#/C05"));
    expect(await row("Auto 1: VIN")).toBeTruthy();
  });

  it("a certificate in the Results table opens its run log and scrolls to it", async () => {
    open("#/results");
    const link = (await screen.findAllByRole("link", { name: "C02" }))[1];
    expect(link.getAttribute("href")).toBe("#/C02/log/run2");
    fireEvent.click(link);
    await waitFor(() => expect(scrolled.some((e) => e.classList.contains("panel"))).toBe(true));
    expect(screen.getByRole("tab", { name: "Run log" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Run 2" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("one click puts the ownership permit's VIN on C04 and the VIN conflict clears", async () => {
    open("#/C04");
    const vin = await row("Auto 1: VIN");
    expect(within(vin).getByText("Conflict")).toBeTruthy();
    fireEvent.click(within(vin).getByRole("button", { name: "Use the permit's VIN" }));
    const after = await row("Auto 1: VIN");
    expect(within(after).getByText("Broker edit")).toBeTruthy();
    expect(vinCheckOk(within(after).getByText(/^\w{17}$/, { selector: ".frow-value" }).textContent!)).toBe(true);
  });

  it("arrow keys move between tabs", async () => {
    open("#/C01/oaf");
    const first = await screen.findByRole("tab", { name: "OAF 1 draft" });
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const spec = screen.getByRole("tab", { name: "Same coverage" });
    expect(spec.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(spec);
    expect(window.location.hash).toBe("#/C01/spec");
    fireEvent.keyDown(spec, { key: "End" });
    expect(screen.getByRole("tab", { name: "Run log" }).getAttribute("aria-selected")).toBe("true");
  });

  it("a failed certificate's error clears once another loads", async () => {
    failing = new Set(["/data/C07.json"]);
    open("#/C07");
    expect((await screen.findByRole("alert")).textContent).toMatch(/C07/);
    fireEvent.click(screen.getByRole("button", { name: /C01/ }));
    await row("Auto 1: VIN");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says who built it and links the code", async () => {
    open("#/C03");
    await row("Auto 1: VIN");
    expect(screen.getAllByText(/Abdallah Safi/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === REPO)).toBe(true);
  });
});

describe("the first screen", () => {
  it("each line a cheaper quote leaves out changes the headline, the price and the picture, at her certificate's prices", async () => {
    open("");
    const h1 = await screen.findByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("A quote $873 cheaper can just be $873 less cover.");
    expect(document.querySelector(".scene")!.getAttribute("class")).toBe("scene is-storm is-crash");
    fireEvent.click(screen.getByRole("button", { name: /Theft, hail and fire/ }));
    expect(h1.textContent).toBe("A quote $642 cheaper can just be $642 less cover.");
    expect(document.querySelector(".scene")!.getAttribute("class")).toBe("scene is-crash");
    fireEvent.click(screen.getByRole("button", { name: /Extra medical and care/ }));
    expect(h1.textContent).toBe("A quote $699 cheaper can just be $699 less cover.");
    expect(screen.getByText("$1,556")).toBeTruthy();
    for (const n of [/in a crash she causes/, /Extra medical and care/]) fireEvent.click(screen.getByRole("button", { name: n }));
    expect(h1.textContent).toBe("Same cover, so a cheaper quote is a real saving.");
    expect(document.querySelector(".scene")!.getAttribute("class")).toBe("scene");
  });
  it("opens on C04 with PolicyMe's six items, and the headline count comes from them", async () => {
    open("");
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /pre-fills/ }).textContent).toBe("A switching driver's certificate pre-fills 5 of PolicyMe's 6 quote items.");
    await row("Auto 1: VIN");
    expect(window.location.hash).toBe("#/C04");
    expect(screen.getByRole("tab", { name: "PolicyMe's quote list" }).getAttribute("aria-selected")).toBe("true");
    for (const t of ["License number for all drivers on your policy", "Driving history", "Selected coverage options"])
      expect(screen.getByText(t)).toBeTruthy();
    expect(screen.getAllByText("On the certificate")).toHaveLength(2);
    expect(screen.getAllByText("Partly on it")).toHaveLength(3);
    expect(screen.getAllByText("Not on it")).toHaveLength(1);
    expect(document.querySelector(".tally strong")!.textContent).toBe("5 of 6");
  });

  it("plays the read row by row, catches C04's VIN as it goes, and pauses", async () => {
    reduce = false;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open("#/C04");
    await screen.findByText("Auto 1: VIN");
    expect(status()).toMatch(/Reading \d+ of \d+/);
    expect(document.querySelectorAll(".frow.is-pending").length).toBeGreaterThan(10);
    expect(document.querySelector(".tally strong")!.textContent).toBe("0 of 6");
    // Pause holds it still.
    fireEvent.click(screen.getByRole("button", { name: "Pause the read" }));
    const held = document.querySelectorAll(".frow.is-pending").length;
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(document.querySelectorAll(".frow.is-pending").length).toBe(held);
    fireEvent.click(screen.getByRole("button", { name: "Resume the read" }));
    await act(async () => { vi.advanceTimersByTime(15000); });
    expect(document.querySelectorAll(".frow.is-pending").length).toBe(0);
    expect(within(await row("Auto 1: VIN")).getByText("Conflict")).toBeTruthy();
    expect(status()).toMatch(/Conflict/);
    expect(document.querySelector(".tally strong")!.textContent).toBe("5 of 6");
    expect(screen.getByRole("button", { name: "Replay the read" })).toBeTruthy();
  });

  it("with reduced motion the read lands at once and nothing moves", async () => {
    open("#/C04");
    await row("Auto 1: VIN");
    expect(document.querySelectorAll(".frow.is-pending").length).toBe(0);
    expect(document.querySelector(".scan")).toBeNull();
  });

  it("typed values of your own run the rule checks for real", async () => {
    open("#/YOURS");
    fireEvent.click(await screen.findByRole("button", { name: "type the values" }));
    const vin = await row("Auto 1: VIN");
    fireEvent.click(within(vin).getByRole("button", { name: /Auto 1: VIN/ }));
    fireEvent.click(within(vin).getByRole("button", { name: "Edit as the broker" }));
    fireEvent.change(within(vin).getByLabelText(/Correct vin/i), { target: { value: "1FTFW1E55MFA32816" } });
    fireEvent.click(within(vin).getByRole("button", { name: "Save and re-check" }));
    expect(within(await row("Auto 1: VIN")).getByText("VIN check digit.")).toBeTruthy();
    const fixed = await row("Auto 1: VIN");
    fireEvent.click(within(fixed).getByRole("button", { name: "Edit as the broker" }));
    fireEvent.change(within(fixed).getByLabelText(/Correct vin/i), { target: { value: "2HKRS3H7XSH302177" } });
    fireEvent.click(within(fixed).getByRole("button", { name: "Save and re-check" }));
    const ok = await row("Auto 1: VIN");
    expect(within(ok).queryByText("VIN check digit.")).toBeNull();
    expect(within(ok).getByText("Broker edit")).toBeTruthy();
  });
});

describe("a visitor's own values", () => {
  it("never show as Filled or as a clean read, in any tab, and an empty claims list says nothing was read (Codex 2, 9)", async () => {
    open("#/YOURS");
    fireEvent.click(await screen.findByRole("button", { name: "type the values" }));
    await row("Auto 1: VIN");
    expect(screen.queryByText("Filled")).toBeNull();
    expect(document.querySelector(".panel-head .status strong")!.textContent).not.toBe("Clean read");
    expect(screen.getAllByText("None read or typed").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("tab", { name: "Same coverage" }));
    expect(screen.queryByText("Filled")).toBeNull();
  });
  it("are checked as of today, not the day the recorded runs were made", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2027, 2, 20, 12) });
    open("#/YOURS");
    fireEvent.click(await screen.findByRole("button", { name: "type the values" }));
    const exp = await row("Expiry date");
    fireEvent.click(within(exp).getByRole("button", { name: /Expiry date/ }));
    fireEvent.click(within(exp).getByRole("button", { name: "Edit as the broker" }));
    fireEvent.change(within(exp).getByLabelText(/Correct expiry date/i), { target: { value: "2027-03-01" } });
    fireEvent.click(within(exp).getByRole("button", { name: "Save and re-check" }));
    expect(within(await row("Expiry date")).getByText(/Expired 2027-03-01, before 2027-03-20/)).toBeTruthy();
  });
});
