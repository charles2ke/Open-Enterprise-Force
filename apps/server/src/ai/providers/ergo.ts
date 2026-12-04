import { OpenAiProvider } from './openai.ts';

/**
 * AWS Ergo (Amazon Ergo 1.0) through Amazon Bedrock's OpenAI-compatible Chat Completions API, authenticated with a
 * Bedrock API key. The model always reasons, and its reasoning counts toward the output token limit.
 */
export class ErgoProvider extends OpenAiProvider {
  override readonly name = 'ergo' as const;
  protected override readonly label = 'Amazon Bedrock';
}
