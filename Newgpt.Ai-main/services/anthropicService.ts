import type { UploadedFile, Model } from '../types';

const getHeaders = () => {
  const apiKey = process.env.ANTHROPIC_API_KEY || '';
  return {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
  };
};

const buildContent = (prompt: string, file: UploadedFile | null) => {
  const parts: any[] = [{ type: 'text', text: prompt }];
  if (file) {
    parts.push({
      type: 'input_image',
      source: {
        type: 'base64',
        media_type: file.mimeType,
        data: file.base64,
      },
    });
  }
  return parts;
};

export const generateTextStream = async (
  model: Model,
  prompt: string,
  file: UploadedFile | null,
  onStreamUpdate: (chunk: string) => void,
  onStreamEnd: () => void,
) => {
  const body = {
    model: model.anthropicModel || 'claude-3-5-sonnet-latest',
    max_tokens: 4096,
    stream: true,
    messages: [
      {
        role: 'user',
        content: buildContent(prompt, file),
      },
    ],
  };

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(body),
  });

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let done = false;
  while (!done) {
    const { value, done: rdDone } = await reader.read();
    done = rdDone;
    if (value) {
      const text = decoder.decode(value);
      const lines = text.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const json = line.replace('data: ', '');
        if (!json || json === '[DONE]') continue;
        try {
          const payload = JSON.parse(json);
          if (payload.type === 'content_block_delta' && payload.delta?.text) {
            onStreamUpdate(payload.delta.text);
          }
        } catch {}
      }
    }
  }
  onStreamEnd();
};
