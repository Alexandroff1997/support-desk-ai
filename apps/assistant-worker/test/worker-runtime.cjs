const workerEntry = require.resolve('../dist/main.js');

function loadWorkerModule() {
  return require('../dist/app.module').AppModule;
}

function loadAssistantTools() {
  const {
    cases,
    measureRetrieval,
    assessDraft,
  } = require('./assistant-evaluation.cjs');
  const {
    FixtureAssistantModel,
  } = require('../dist/modules/assistant-worker/model/fixture-assistant-model');
  const {
    OpenAiAssistantModel,
  } = require('../dist/modules/assistant-worker/model/open-ai-assistant-model');
  const {
    indexFixturePolicies,
  } = require('../dist/modules/assistant-worker/knowledge/index-policies');
  const {
    KnowledgeRepository,
  } = require('../dist/modules/assistant-worker/knowledge/knowledge.repository');
  const {
    DraftJobRepository,
  } = require('../dist/modules/assistant-worker/drafts/draft-job.repository');
  const {
    createAssistantModel,
  } = require('../dist/modules/assistant-worker/model/configured-model');
  const { validateEnv: validateWorkerEnv } = require('../dist/config/env.schema');
  return {
    cases,
    measureRetrieval,
    assessDraft,
    FixtureAssistantModel,
    OpenAiAssistantModel,
    indexFixturePolicies,
    KnowledgeRepository,
    DraftJobRepository,
    createAssistantModel,
    validateWorkerEnv,
  };
}

module.exports = { workerEntry, loadWorkerModule, loadAssistantTools };
