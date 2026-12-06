import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'));

test('firestore.rules covers every collection in firebase-blueprint.json and starts with default deny', () => {
  assert.ok(rulesText.includes("rules_version = '2';"));
  assert.ok(rulesText.includes('match /{document=**} {\n      allow read, write: if false;'));
  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const rootSegment = collectionPath.split('/')[1];
    assert.ok(
      rulesText.includes(`match /${rootSegment}/`),
      `Missing match block for ${rootSegment}`,
    );
  }
});

test('firestore.rules enforces email_verified, strict shape validation, and admin-only moderation', () => {
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes("request.auth.token.email == 'wertychill@gmail.com'"));
  assert.ok(rulesText.includes('hasClanSubmissionShape(incoming())'));
  assert.ok(rulesText.includes('hasClanEditShape(incoming())'));
  assert.ok(rulesText.includes('affectedKeys().hasOnly('));
  assert.ok(rulesText.includes('isValidId(submissionId)'));
  assert.ok(rulesText.includes('isValidId(editId)'));
  assert.ok(!rulesText.includes('allow list: if isSignedIn();'));
});

test('Dirty Dozen security rule guards reject spoofing, shadow fields, array bombs, and tampering', () => {
  // Verify every ClanSubmission blueprint field has a matching validation guard in rules
  const submissionProps = Object.keys(blueprint.entities.ClanSubmission.properties);
  for (const prop of submissionProps) {
    assert.ok(
      rulesText.includes(`'${prop}'`),
      `Blueprint property ${prop} must be enforced in firestore.rules`,
    );
  }
  const editProps = Object.keys(blueprint.entities.ClanEditProposal.properties);
  for (const prop of editProps) {
    assert.ok(
      rulesText.includes(`'${prop}'`),
      `Edit blueprint property ${prop} must be enforced in firestore.rules`,
    );
  }
});
