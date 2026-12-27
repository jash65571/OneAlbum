import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import {
  writer,
  openBackup,
  protectedBackup,
  envelopeSize,
} from "../../components/backup-privacy.ts";
const password = randomUUID(),
  frame = 4194304;
async function wrap(data, pass = password) {
  const parts = [];
  const output = await writer(
    { add: (x) => parts.push(x), drain: async () => {} },
    data.length,
    pass,
  );
  for (let i = 0; i < data.length; i += 319771)
    await output.write(data.subarray(i, i + 319771));
  await output.end();
  return Buffer.concat(parts);
}
test("Protected backup round-trip with unordered reads across multiple large frames", async () => {
  const data = randomBytes(frame * 2 + 137);
  const bytes = await wrap(data),
    blob = new Blob([bytes]);
  assert.equal(bytes.length, envelopeSize(data.length));
  assert.equal(await protectedBackup(blob), true);
  assert.equal(bytes.includes(data.subarray(0, 128)), false);
  const plain = await openBackup(blob, password);
  assert.equal(plain.size, data.length);
  for (const [start, end] of [
    [frame * 2, data.length],
    [0, 85],
    [11, frame + 1],
    [frame, frame],
    [0, data.length],
  ]) {
    const read = Buffer.from(
      await (await plain.read(start, end)).arrayBuffer(),
    );
    assert(read.equals(data.subarray(start, end)));
  }
  await assert.rejects(plain.read(-1, 2));
  await assert.rejects(plain.read(0, data.length + 1));
  const raw = new Blob([data]);
  assert.equal(await protectedBackup(raw), false);
  assert.equal((await openBackup(raw)).size, data.length);
});
test("Protected archive refuses a wrong password, changed header, damaged or truncated file, and reordered frames", async () => {
  const bytes = await wrap(randomBytes(frame * 2 + 6));
  const read = async (data, pass = password) =>
    (await openBackup(new Blob([data]), pass)).read(0, frame * 2 + 6);
  await assert.rejects(read(bytes, randomUUID()), /Wrong backup/);
  await assert.rejects(read(bytes.subarray(0, -1)), /damaged backup/);
  for (const i of [60, bytes.length - 1]) {
    const bad = Buffer.from(bytes);
    bad[i] ^= 1;
    await assert.rejects(read(bad), /damaged backup/);
  }
  const second = 64 + frame + 16,
    last = second + frame + 16;
  await assert.rejects(
    read(
      Buffer.concat([
        bytes.subarray(0, 64),
        bytes.subarray(second, last),
        bytes.subarray(64, second),
        bytes.subarray(last),
      ]),
    ),
    /damaged backup/,
  );
});
test("Independent exports differ, short passwords and partial writes are rejected", async () => {
  const data = randomBytes(256);
  assert(!(await wrap(data)).equals(await wrap(data)));
  await assert.rejects(wrap(data, "short"), /12 characters/);
  const out = await writer(
    { add: () => {}, drain: async () => {} },
    data.length,
    password,
  );
  await out.write(data.subarray(0, 100));
  await assert.rejects(out.end(), /incomplete/);
  await assert.rejects(out.write(data), /changed/);
});
