import assert from "node:assert/strict";
import { test } from "node:test";
import {
  shouldFormatPersonNamesForRequest,
  uppercasePersonName,
  uppercasePersonNamesForDisplay,
} from "../../artifacts/tkd365pro/src/lib/normalizePersonName.ts";

test("display formatting uppercases full, first, last, and aliased person names", () => {
  const source = [{
    full_name: "léa n’goran",
    first_name: "maë",
    last_name: "côte d’ivoire",
    athleteFullName: "yaya traoré",
    club_name: "club du centre",
  }];
  const formatted = uppercasePersonNamesForDisplay(
    source,
    "https://tkd.example/rest/v1/user_profiles",
  );

  assert.deepEqual(formatted, [{
    full_name: "LÉA N’GORAN",
    first_name: "MAË",
    last_name: "CÔTE D’IVOIRE",
    athleteFullName: "YAYA TRAORÉ",
    club_name: "club du centre",
  }]);
  assert.equal(source[0].full_name, "léa n’goran", "display formatting must not mutate fetched values");
});

test("generic names are normalized only for person rows and person joins", () => {
  const formatted = uppercasePersonNamesForDisplay(
    [{
      name: "awa koné",
      athlete: { name: "moussa diallo" },
      competition: { name: "open national" },
      club: { name: "club du centre" },
    }],
    "https://tkd.example/rest/v1/athletes",
  );

  assert.deepEqual(formatted, [{
    name: "AWA KONÉ",
    athlete: { name: "MOUSSA DIALLO" },
    competition: { name: "open national" },
    club: { name: "club du centre" },
  }]);
});

test("club and competition names keep their original casing", () => {
  const formatted = uppercasePersonNamesForDisplay(
    [{ name: "Club des Étoiles", competition_name: "Open National" }],
    "https://tkd.example/rest/v1/clubs",
  );

  assert.deepEqual(formatted, [{ name: "Club des Étoiles", competition_name: "Open National" }]);
});

test("response normalization skips requests that cannot contain person-name fields", () => {
  assert.equal(
    shouldFormatPersonNamesForRequest("https://tkd.example/rest/v1/user_profiles?select=*"),
    true,
  );
  assert.equal(
    shouldFormatPersonNamesForRequest("https://tkd.example/rest/v1/results?select=id,athlete_name,rank"),
    true,
  );
  assert.equal(
    shouldFormatPersonNamesForRequest("https://tkd.example/rest/v1/clubs?select=*"),
    false,
  );
  assert.equal(
    shouldFormatPersonNamesForRequest("https://tkd.example/rest/v1/entries?select=*,athlete:athletes(name)"),
    true,
  );
  assert.equal(shouldFormatPersonNamesForRequest("https://tkd.example/rest/v1/rpc/public_results"), true);
  assert.equal(shouldFormatPersonNamesForRequest("https://tkd.example/api/athletes/active"), true);
});

test("empty person names remain empty and existing write normalization is unchanged", () => {
  assert.equal(uppercasePersonName(null), "");
  assert.deepEqual(
    uppercasePersonNamesForDisplay(
      [{ athlete_name: "", referee_name: null }],
      "https://tkd.example/rest/v1/competition_results",
    ),
    [{ athlete_name: "", referee_name: null }],
  );
  assert.equal(uppercasePersonName("éva lou"), "ÉVA LOU");
});
