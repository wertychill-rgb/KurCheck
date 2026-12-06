import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUTORIAL_STEPS,
  clampTutorialStepIndex,
  getTutorialProgressLabel,
} from './tutorialSteps';

test('TUTORIAL_STEPS provides ordered multi-step onboarding coverage', () => {
  assert.equal(TUTORIAL_STEPS.length, 4);
  assert.ok(TUTORIAL_STEPS[1].title.includes('Scam Rate'));
  assert.ok(TUTORIAL_STEPS[1].highlights.some((h) => h.includes('Scam Rate')));
  assert.ok(TUTORIAL_STEPS[1].highlights.some((h) => h.includes('Cheater Risk')));
  assert.ok(TUTORIAL_STEPS[0].examples && TUTORIAL_STEPS[0].examples.length >= 4);
  for (const step of TUTORIAL_STEPS) {
    assert.ok(step.highlights.length >= 3);
    assert.ok(step.mascotLine.trim().length > 10);
  }
});

test('clampTutorialStepIndex and getTutorialProgressLabel stay bounded', () => {
  assert.equal(clampTutorialStepIndex(-3), 0);
  assert.equal(clampTutorialStepIndex(0), 0);
  assert.equal(clampTutorialStepIndex(2.8), 2);
  assert.equal(clampTutorialStepIndex(99), TUTORIAL_STEPS.length - 1);
  assert.equal(clampTutorialStepIndex(Number.NaN), 0);
  assert.equal(getTutorialProgressLabel(0), 'Step 1 of 4');
  assert.equal(getTutorialProgressLabel(3), 'Step 4 of 4');
});
