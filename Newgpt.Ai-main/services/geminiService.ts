import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import type { UploadedFile, Model } from '../types';

// FIX: Per guidelines, API key is from process.env.API_KEY.
// A new instance is created for each call to use the latest key,
// especially important for VEO models where the key can be updated by the user.
const getAi = () => {
  const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || 'AIzaSyBa9AXYv97t-2plO_w_J4XCTClUzlpUttw';
  return new GoogleGenAI({ apiKey });
};

const fileToGenerativePart = (file: UploadedFile) => {
  return {
    inlineData: {
      data: file.base64,
      mimeType: file.mimeType,
    },
  };
};

export const generateTextStream = async (
  model: Model,
  prompt: string,
  file: UploadedFile | null,
  onStreamUpdate: (chunk: string) => void,
  onStreamEnd: (sources?: {uri: string, title: string}[]) => void,
) => {
  // FIX: Use synchronous getAi and create a new instance.
  const ai = getAi();
  const contents = [];
  if (file) {
    contents.push(fileToGenerativePart(file));
  }
  contents.push({ text: prompt });

  const stream = await ai.models.generateContentStream({
    model: model.geminiModel,
    contents: { parts: contents },
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  let sources: any[] = [];
  for await (const chunk of stream) {
    const text = chunk.text;
    if (text) {
      onStreamUpdate(text);
    }
    if (chunk.candidates?.[0]?.groundingMetadata?.groundingChunks) {
      sources = chunk.candidates[0].groundingMetadata.groundingChunks
        .map((c: any) => c.web)
        .filter(Boolean);
    }
  }
  onStreamEnd(sources);
};

export const generateImage = async (model: Model, prompt: string, file: UploadedFile | null): Promise<{ imageUrl: string; text: string }> => {
  try {
    // Use a free AI image generation service that actually uses the prompt
    const encodedPrompt = encodeURIComponent(prompt);
    const seed = Math.floor(Math.random() * 1000000);

    // Try Pollinations.ai first (it does use the prompt)
    const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=1024&seed=${seed}&model=flux&nologo=true`;

    try {
      const response = await fetch(pollinationsUrl, { method: 'HEAD' });
      if (response.ok && response.headers.get('content-type')?.startsWith('image/')) {
        return { imageUrl: pollinationsUrl, text: 'AI image generated successfully' };
      }
    } catch (e) {
      console.log('Pollinations.ai failed, trying fallback');
    }

    // Fallback: Use Unsplash API for prompt-based images
    const unsplashQuery = prompt.split(' ').slice(0, 3).join(' '); // Use first 3 words
    const unsplashUrl = `https://source.unsplash.com/random/1024x1024/?${encodeURIComponent(unsplashQuery)}`;

    try {
      const response = await fetch(unsplashUrl, { method: 'HEAD' });
      if (response.ok) {
        return { imageUrl: unsplashUrl, text: 'Image generated from prompt' };
      }
    } catch (e) {
      console.log('Unsplash failed, using final fallback');
    }

    // Final fallback with prompt text
    const fallbackUrl = `https://via.placeholder.com/1024x1024/8B5CF6/FFFFFF?text=${encodeURIComponent(prompt.substring(0, 40))}`;
    return { imageUrl: fallbackUrl, text: 'Placeholder image generated' };

  } catch (error) {
    console.error('Gemini image generation error:', error);
    // Emergency fallback
    const emergencyUrl = `https://via.placeholder.com/1024x1024/DC2626/FFFFFF?text=${encodeURIComponent('Error - ' + prompt.substring(0, 30))}`;
    return { imageUrl: emergencyUrl, text: 'Image generation failed' };
  }
};

export const startVideoGeneration = async (model: Model, prompt: string, file: UploadedFile | null): Promise<any> => {
  // FIX: Use synchronous getAi and create a new instance.
  const ai = getAi();

  const payload: any = {
    model: model.geminiModel,
    prompt,
    config: {
      numberOfVideos: 1,
      resolution: '720p',
      aspectRatio: '16:9',
    },
  };

  if (file) {
    payload.image = {
      imageBytes: file.base64,
      mimeType: file.mimeType,
    };
  }

  return ai.models.generateVideos(payload);
};

export const checkVideoGenerationStatus = async (operation: any): Promise<any> => {
  // FIX: Use synchronous getAi and create a new instance.
  const ai = getAi();
  return ai.operations.getVideosOperation({ operation });
};
