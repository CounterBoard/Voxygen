import test from "node:test";
import assert from "node:assert/strict";
import { json, withCors } from "../bot/src/shared/responses.js";
import { createApiRouter } from "../bot/src/http/router.js";

const router = createApiRouter({
  json,
  withCors,
  health: async () => json({ ok: true, route: "health" }),
  getTerritories: async () => json({ ok: true, route: "territories" }),
  saveRating: async () => json({ ok: true, route: "rating-save" }),
  updateManagedUser: async (_request, _env, id) => json({ ok: true, route: "user-update", id }),
  deleteManagedUser: async (_request, _env, id) => json({ ok: true, route: "user-delete", id }),
  serveCustomizationItemImage: async (_request, _env, id) => json({ ok: true, route: "customization-image", id }),
  updateComment: async () => json({ ok: true, route: "comment-update" }),
  deleteComment: async () => json({ ok: true, route: "comment-delete" }),
  saveRecruitment: async () => json({ ok: true, route: "recruitment-save" }),
  setRecruitmentContact: async () => json({ ok: true, route: "recruitment-contact" }),
});

test("API router preserves OPTIONS and health dispatch", async () => {
  const options = await router(new Request("https://voxygen.test/api/health", { method: "OPTIONS" }), {}, {}, "req-1");
  assert.equal(options.status, 204);
  const health = await router(new Request("https://voxygen.test/api/health"), {}, {}, "req-2");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, route: "health" });
});

test("API router preserves method-specific route dispatch and not-found response", async () => {
  const territories = await router(new Request("https://voxygen.test/api/territories"), {}, {}, "req-3");
  assert.deepEqual(await territories.json(), { ok: true, route: "territories" });
  const missing = await router(new Request("https://voxygen.test/api/no-such-route"), {}, {}, "req-4");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, "Route not found");
});

test("API router keeps the root service descriptor", async () => {
  const response = await router(new Request("https://voxygen.test/"), {}, {}, "req-5");
  const body = await response.json();
  assert.equal(body.worker, "voxygen");
  assert.equal(body.endpoints.webhook, "/api/webhook");
});


test("API router removes the unwired recruitment GET while preserving recruitment writes", async () => {
  const missing = await router(new Request("https://voxygen.test/api/recruitment"), {}, {}, "req-6");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, "Route not found");

  const save = await router(new Request("https://voxygen.test/api/recruitment", { method: "POST" }), {}, {}, "req-7");
  assert.equal(save.status, 200);
  assert.deepEqual(await save.json(), { ok: true, route: "recruitment-save" });

  const contact = await router(new Request("https://voxygen.test/api/recruitment/contact", { method: "POST" }), {}, {}, "req-8");
  assert.equal(contact.status, 200);
  assert.deepEqual(await contact.json(), { ok: true, route: "recruitment-contact" });
});


test("API router removes the unused individual ratings listing and preserves rating writes", async () => {
  const missing = await router(new Request("https://voxygen.test/api/ratings?territoryId=city-1"), {}, {}, "req-9");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, "Route not found");

  const save = await router(new Request("https://voxygen.test/api/ratings", { method: "POST" }), {}, {}, "req-10");
  assert.equal(save.status, 200);
  assert.deepEqual(await save.json(), { ok: true, route: "rating-save" });
});


test("API router removes obsolete endpoints and REST aliases while preserving the active POST contracts", async () => {
  const removed = [
    ["POST", "/api/territories/claim-owner"],
    ["GET", "/api/vox-grid"],
    ["POST", "/api/vox-grid"],
    ["POST", "/api/vox-grid/reset"],
    ["PATCH", "/api/admin/users/123"],
    ["DELETE", "/api/admin/users/123"],
    ["PATCH", "/api/comments"],
    ["DELETE", "/api/comments"],
  ];
  for (const [method, path] of removed) {
    const response = await router(new Request(`https://voxygen.test${path}`, { method }), {}, {}, `removed-${method}-${path}`);
    assert.equal(response.status, 404, `${method} ${path}`);
  }

  const userUpdate = await router(new Request("https://voxygen.test/api/admin/users/update/123", { method: "POST" }), {}, {}, "canonical-user-update");
  assert.deepEqual(await userUpdate.json(), { ok: true, route: "user-update", id: "123" });
  const userDelete = await router(new Request("https://voxygen.test/api/admin/users/delete/123", { method: "POST" }), {}, {}, "canonical-user-delete");
  assert.deepEqual(await userDelete.json(), { ok: true, route: "user-delete", id: "123" });
  const commentUpdate = await router(new Request("https://voxygen.test/api/comments/update", { method: "POST" }), {}, {}, "canonical-comment-update");
  assert.deepEqual(await commentUpdate.json(), { ok: true, route: "comment-update" });
  const commentDelete = await router(new Request("https://voxygen.test/api/comments/delete", { method: "POST" }), {}, {}, "canonical-comment-delete");
  assert.deepEqual(await commentDelete.json(), { ok: true, route: "comment-delete" });
  const markerImage = await router(new Request("https://voxygen.test/api/customization/items/marker-1/image"), {}, {}, "marker-image");
  assert.deepEqual(await markerImage.json(), { ok: true, route: "customization-image", id: "marker-1" });

});
