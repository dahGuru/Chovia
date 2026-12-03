import { expect, test } from "@playwright/test";

test("marketing homepage explains the customer, restaurant, and rider workflows", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Good food, connected kitchens, and dependable local delivery.",
    }),
  ).toBeVisible();
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    "content",
    "CHOVIA — Food around you. Made easy.",
  );
  await expect(
    page.getByRole("heading", { name: "Purpose-built tools for every side of the order." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "From checkout to doorstep in four clear steps." }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Partner With CHOVIA" }).first()).toHaveAttribute(
    "href",
    "#partner",
  );
  await expect(
    page.getByRole("heading", { name: "A few things to know about CHOVIA." }),
  ).toBeVisible();
  await expect(page.getByText("How does rider verification work?")).toBeVisible();
});

test("marketing legal, contact, and recruitment pages disclose unpublished status", async ({
  page,
}) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "Privacy Policy", exact: true })).toBeVisible();
  await expect(page.getByText("This page is not an operative privacy policy.")).toBeVisible();

  await page.goto("/terms");
  await expect(page.getByRole("heading", { name: "Terms and Conditions" })).toBeVisible();
  await expect(page.getByText("These terms are not available for acceptance.")).toBeVisible();

  await page.goto("/contact");
  await expect(page.getByText("Contact channel unavailable")).toBeVisible();
  await expect(page.getByText("This page does not accept or transmit messages.")).toBeVisible();

  await page.goto("/partners");
  await expect(
    page.getByRole("heading", { name: "Partner and rider opportunities" }),
  ).toBeVisible();
  await expect(page.getByText("Applications are not being collected.")).toBeVisible();
  await expect(
    page.getByText(
      "This page intentionally has no submission form; no application will be sent or stored here.",
    ),
  ).toBeVisible();
});
