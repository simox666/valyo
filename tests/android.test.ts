import { test } from "node:test";
import assert from "node:assert/strict";
import { androidFingerprints, assetLinks, ANDROID_PACKAGE } from "../lib/app/android.ts";

const A = "0c4b262dc4e54d81b6ea7c93190781fccd0f454047739a0cb41806a88512d6bc";
const A_COLONS = A.toUpperCase().match(/.{2}/g)!.join(":");

test("empreintes Android : avec ou sans deux-points, en majuscules, sans doublon", () => {
  assert.deepEqual(androidFingerprints(A), [A_COLONS]);
  assert.deepEqual(androidFingerprints(`${A_COLONS}, ${A}`), [A_COLONS]);
  assert.deepEqual(androidFingerprints(`${A},\n${"AB".repeat(32)}`), [A_COLONS, Array(32).fill("AB").join(":")]);
});

test("empreintes Android : une valeur absente ou mal formée est ignorée", () => {
  assert.deepEqual(androidFingerprints(undefined), []);
  assert.deepEqual(androidFingerprints(""), []);
  assert.deepEqual(androidFingerprints("abc, " + "ZZ".repeat(32)), []);
});

test("fichier de liaison Android : l'app et ses empreintes", () => {
  const [entry] = assetLinks([A_COLONS]);
  assert.deepEqual(entry.relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(entry.target.package_name, ANDROID_PACKAGE);
  assert.deepEqual(entry.target.sha256_cert_fingerprints, [A_COLONS]);
});
