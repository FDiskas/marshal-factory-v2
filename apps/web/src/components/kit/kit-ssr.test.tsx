import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { KbdHint } from "./kbd-hint";
import { SettingsRow, SettingsRows, SettingsSection } from "./settings";
import { Stat, StatsStrip } from "./stats";

describe("StatsStrip", () => {
  const html = renderToStaticMarkup(
    <StatsStrip label="Today">
      <Stat label="Waiting" tone="accent" value={3} />
      <Stat hint="since midnight" label="Spend" value="$4.20" />
      <Stat label="Running" value={1} />
    </StatsStrip>,
  );

  test("renders each stat as a term and its value in one labeled list", () => {
    expect(html).toContain('<dl aria-label="Today"');
    expect(html.match(/<dt[^>]*>([^<]*)<\/dt>/g)?.map((dt) => dt.replace(/<[^>]+>/g, ""))).toEqual(["Waiting", "Spend", "Running"]);
    expect(html).toMatch(/<dd[^>]*>\$4\.20<\/dd><dd[^>]*>since midnight<\/dd>/);
  });

  test("colors only the stat that needs attention", () => {
    expect(html.match(/text-primary/g)).toHaveLength(1);
    expect(html).toMatch(/<dd class="[^"]*text-primary[^"]*">3<\/dd>/);
  });

  test("lays out one column per stat in a wide container", () => {
    expect(html).toContain("@2xl:grid-cols-3");
  });

  test("leaves the hint out when there is none", () => {
    expect(html.match(/<dd/g)).toHaveLength(4);
  });
});

describe("SettingsRow", () => {
  test("labels the control it names and places it beside the help", () => {
    const html = renderToStaticMarkup(
      <SettingsSection description="How jobs run." title="Defaults">
        <SettingsRows>
          <SettingsRow help="Used when a job names none." htmlFor="model" label="Model">
            <input id="model" />
          </SettingsRow>
          <SettingsRow label="Plain row" />
        </SettingsRows>
      </SettingsSection>,
    );
    expect(html).toContain("<h2");
    expect(html).toMatch(/<label[^>]*for="model"[^>]*>Model<\/label>/);
    expect(html).toContain("Used when a job names none.");
    expect(html).toMatch(/<p[^>]*>Plain row<\/p><\/div><\/div>/);
  });
});

describe("KbdHint", () => {
  test("renders each key, then the label", () => {
    const html = renderToStaticMarkup(<KbdHint keys={["J", "K"]} label="move" />);
    expect(html.match(/<kbd[^>]*data-slot="kbd"[^>]*>(J|K)<\/kbd>/g)).toHaveLength(2);
    expect(html).toMatch(/<\/kbd>move<\/span>$/);
  });
});
