// The AI models Bench Only uses, what they cost, and the settings they need.
// The same names are written out in AdminPage.jsx, DocsPage.jsx, FormCheckPage.jsx and public/llms.txt.

export const STANDARD_MODEL = 'gpt-6-luna';

// Only ever used for an admin: see selectedModel in the workout and program functions.
export const PREMIUM_MODEL = 'gpt-6.1-terra';

// Dollars per million tokens
const PRICES = {
  [STANDARD_MODEL]: { input: 0.10, output: 0.50 },
  [PREMIUM_MODEL]: { input: 1.00, output: 5.00 },
};

/**
 * The part of a chat completion request that depends on the model.
 *
 * GPT-6 models think before they answer unless told not to. Thinking takes time, counts
 * towards maxTokens and rules out a temperature, so it stays off.
 */
export function modelRequest({ model = STANDARD_MODEL, maxTokens, temperature }) {
  return {
    model,
    reasoning_effort: 'none',
    max_completion_tokens: maxTokens,
    temperature,
  };
}

/** What a request cost, in dollars, for the usage logs. */
export function costOf(usage, model = STANDARD_MODEL) {
  const { input, output } = PRICES[model] || PRICES[STANDARD_MODEL];
  return ((usage?.prompt_tokens || 0) * input + (usage?.completion_tokens || 0) * output) / 1e6;
}
