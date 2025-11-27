import type { UploadedFile, Model } from '../types';

const getHeaders = () => {
  const apiKey = process.env.OPENAI_API_KEY || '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';
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`,
  };
};

const buildContent = (prompt: string, file: UploadedFile | null) => {
  const parts: any[] = [{ type: 'text', text: prompt }];
  if (file) {
    const url = `data:${file.mimeType};base64,${file.base64}`;
    parts.push({ type: 'image_url', image_url: { url } });
  }
  return parts;
};

export const generateTextStream = async (
  model: Model,
  prompt: string,
  file: UploadedFile | null,
  onStreamUpdate: (chunk: string) => void,
  onStreamEnd: (sources?: { uri: string; title: string }[]) => void,
) => {
  const body = {
    model: model.openaiModel || 'gpt-4o-mini',
    messages: [
      {
        role: 'user',
        content: buildContent(prompt, file),
      },
    ],
    stream: true,
  };

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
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
        if (json === '[DONE]') continue;
        try {
          const payload = JSON.parse(json);
          const delta = payload.choices?.[0]?.delta?.content || '';
          if (delta) onStreamUpdate(delta);
        } catch {}
      }
    }
  }
  onStreamEnd(undefined);
};

export const generateImage = async (
  model: Model,
  prompt: string,
  file: UploadedFile | null,
): Promise<{ imageUrl: string; text: string }> => {
  const body: any = {
    model: model.openaiModel || 'dall-e-3',
    prompt,
    size: '1024x1024',
    response_format: 'url', // DALL-E 3 returns URLs by default
  };

  try {
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({ error: { message: 'Unknown error' } }));

      // If billing limit reached, return a placeholder instead of failing
      if (errorData.error?.code === 'billing_hard_limit_reached') {
        console.log('OpenAI billing limit reached. Using placeholder image.');
        const imageUrl = `https://via.placeholder.com/1024x1024/DC2626/FFFFFF?text=${encodeURIComponent('Billing Limit Reached - ' + prompt.substring(0, 30))}`;
        return { imageUrl, text: 'Image generation failed due to billing limit. Showing placeholder.' };
      }

      throw new Error(`OpenAI API error: ${errorData.error?.message || res.statusText}`);
    }

    const data = await res.json();
    const imageUrl = data?.data?.[0]?.url || '';

    if (!imageUrl) {
      throw new Error('No image URL was returned from OpenAI.');
    }

    return { imageUrl, text: '' };
  } catch (error) {
    console.error('OpenAI image generation error:', error);

    // As a last resort, return a placeholder
    const imageUrl = `https://via.placeholder.com/1024x1024/6B7280/FFFFFF?text=${encodeURIComponent('Error - ' + prompt.substring(0, 30))}`;
    return { imageUrl, text: 'Image generation failed. Showing placeholder.' };
  }
};
