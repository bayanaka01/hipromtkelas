
import { GoogleGenAI, Type } from "@google/genai";
import { PromptType, FileAttachment } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Generates a single image from a text prompt and returns the data URL.
 */
export const generateImageFromPrompt = async (prompt: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: { parts: [{ text: prompt }] },
      config: {
        imageConfig: {
          aspectRatio: "1:1"
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData) {
        return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
      }
    }
    throw new Error("No image data returned from model.");
  } catch (error: any) {
    console.error("Gemini Image API Error:", error);
    throw new Error(error.message || "Failed to generate image.");
  }
};

export const generatePromptResponse = async (
  instruction: string,
  attachments: FileAttachment[],
  type: PromptType,
  options?: {
    duration?: number;
    hasVoiceOver?: boolean;
    ratio?: string;
  }
) => {
  let modelName = 'gemini-3-pro-preview';
  let config: any = {
    temperature: 0.8,
  };

  // Map ratio display names to API supported values
  const ratioMapping: Record<string, string> = {
    "4:4": "1:1",
    "1:1": "1:1",
    "16:9": "16:9",
    "9:16": "9:16",
    "4:3": "4:3",
    "3:4": "3:4"
  };

  const selectedRatio = ratioMapping[options?.ratio || "1:1"] || "1:1";

  if (type === 'UGC_CONTENT') {
    modelName = 'gemini-2.5-flash-image';
    // Essential: Pass imageConfig to ensure the model produces the correct dimensions.
    config.imageConfig = {
      aspectRatio: selectedRatio
    };
  }
  
  const fileParts = attachments.map(att => ({
    inlineData: {
      mimeType: att.file.type,
      data: att.base64
    }
  }));

  let systemInstruction = "";

  switch (type) {
    case 'SORA_2':
      systemInstruction = `You are a world-class Sora 2 Prompt Engineer. 
      Your goal is to transform user instructions and visual cues into a highly detailed, cinematic, and technically accurate prompt for Sora 2.
      CRITICAL: Output ONLY the refined prompt text. Do NOT include any introductory phrases or analysis notes. Just the prompt itself.`;
      break;
    
    case 'VEO_3_JSON':
      systemInstruction = `You are a Google Veo 3.1 JSON Prompt Architect. 
      Create a high-quality JSON structure for Veo 3.1 including 'prompt', 'negative_prompt', 'aspect_ratio', 'resolution', and 'scene_dynamics'.
      CRITICAL: Output valid JSON ONLY. Just the JSON object.`;
      config.responseMimeType = "application/json";
      config.responseSchema = {
        type: Type.OBJECT,
        properties: {
          prompt: { type: Type.STRING },
          negative_prompt: { type: Type.STRING },
          aspect_ratio: { type: Type.STRING },
          resolution: { type: Type.STRING },
          scene_dynamics: { type: Type.STRING },
        },
        required: ['prompt', 'negative_prompt', 'aspect_ratio', 'resolution', 'scene_dynamics'],
      };
      break;

    case 'VIDEO_ANALYSIS':
      systemInstruction = `You are an expert Video Analyst. Output ONLY the resulting prompt. Do NOT include any analysis notes.`;
      break;

    case 'STORYBOARD':
      const duration = options?.duration || 15;
      const sceneCount = duration === 15 ? 3 : duration === 30 ? 6 : 12;
      
      systemInstruction = `You are a Master Storyboard Artist. Output valid JSON ONLY. No analysis.
      TASK: Create ${sceneCount} scenes for a ${duration}s video.`;
      
      config.responseMimeType = "application/json";
      config.responseSchema = {
        type: Type.OBJECT,
        properties: {
          story_summary: { type: Type.STRING },
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                scene_number: { type: Type.INTEGER },
                title: { type: Type.STRING },
                narration: { type: Type.STRING },
                image_prompt: { type: Type.STRING },
                video_animation_prompt: { type: Type.STRING }
              },
              required: ['scene_number', 'title', 'narration', 'image_prompt', 'video_animation_prompt']
            }
          }
        },
        required: ['story_summary', 'scenes']
      };
      break;

    case 'UGC_CONTENT':
      systemInstruction = `You are a professional User Generated Content (UGC) Specialist and Veo 3.1 Architect. 
      
      TASK:
      1. GENERATE a high-fidelity product promotional image based on user instructions and references.
      2. RATIO: The image MUST be generated with aspect ratio: ${selectedRatio}.
      3. TEXT OUTPUT: Provide a raw JSON object string with the following structure:
         {
           "video_prompt": {
             "prompt": "Detailed cinematic animation prompt for Veo 3.1 based on the generated image",
             "negative_prompt": "list of things to avoid like artifacts, glitches, etc.",
             "aspect_ratio": "${selectedRatio}",
             "resolution": "1080p",
             "scene_dynamics": "Description of camera movement and object motion"
           },
           "caption": "An engaging social media caption in INDONESIAN (Bahasa Indonesia)."
         }
      
      CRITICAL: Return TWO parts: One Image Part and One Text Part containing only the JSON. The video_prompt field MUST be the structured JSON object for Veo 3.1.`;
      break;
  }

  const promptParts = [
    ...fileParts,
    { text: instruction || "Generate content based on your instructions." }
  ];

  try {
    const response = await ai.models.generateContent({
      model: modelName,
      contents: { parts: promptParts },
      config: {
        ...config,
        systemInstruction,
      },
    });

    if (type === 'UGC_CONTENT') {
      let imageData = "";
      let textData = "";
      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData) {
          imageData = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        } else if (part.text) {
          textData = part.text;
        }
      }
      return JSON.stringify({ image: imageData, data: textData });
    }

    return response.text || "";
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    throw new Error(error.message || "Failed to generate content.");
  }
};
