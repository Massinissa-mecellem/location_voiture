const assert = require("node:assert/strict");
const test = require("node:test");
const { dateTimeLocalSchema, rentalDays } = require("../dist/utils/date-time-local");
const { intervalsOverlap } = require("../dist/utils/date-interval");
const { requireRole } = require("../dist/modules/auth/auth.middleware");

test("dateTimeLocalSchema accepts valid local schedules and rejects impossible dates", () => {
  assert.equal(dateTimeLocalSchema.safeParse("2026-12-25T09:00").success, true);
  assert.equal(dateTimeLocalSchema.safeParse("2026-02-30T09:00").success, false);
  assert.equal(dateTimeLocalSchema.safeParse("2026-12-25").success, false);
});

test("rentalDays bills every started 24-hour period", () => {
  assert.equal(rentalDays("2026-12-25T09:00", "2026-12-26T09:00"), 1);
  assert.equal(rentalDays("2026-12-25T09:00", "2026-12-26T09:01"), 2);
  assert.equal(rentalDays("2026-12-25T09:00", "2026-12-27T14:30"), 3);
  assert.equal(rentalDays("2026-12-25T09:00", "2026-12-25T09:00"), 0);
});

test("half-open interval overlap permits touching boundaries and rejects intersecting periods", () => {
  const at = (value) => Date.parse(`${value}:00Z`);
  assert.equal(intervalsOverlap(at("2026-12-25T09:00"), at("2026-12-26T09:00"), at("2026-12-26T09:00"), at("2026-12-27T09:00")), false);
  assert.equal(intervalsOverlap(at("2026-12-25T09:00"), at("2026-12-26T09:00"), at("2026-12-26T08:59"), at("2026-12-27T09:00")), true);
});
test("requireRole rejects a manager and allows an administrator", () => {
  const guard = requireRole("administrateur");
  let failure;
  guard({ authUser: { id: 7, name: "Gestionnaire", role: "gestionnaire" } }, {}, (error) => { failure = error; });
  assert.equal(failure?.statusCode, 403);
  let allowed = false;
  guard({ authUser: { id: 1, name: "Admin", role: "administrateur" } }, {}, (error) => { allowed = error === undefined; });
  assert.equal(allowed, true);
});
