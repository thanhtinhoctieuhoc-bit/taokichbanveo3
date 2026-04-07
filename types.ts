
export interface Character {
  name: string;
  description: string;
  voice_description?: string;
}

export interface Scene {
  sceneNumber: number;
  description: string;
  prompt: string;
  prompt_en: string;
}

export interface PromptGenerationResult {
  characters: Character[];
  scenes: Scene[];
}

// Types for Video Prompt Generation
export interface VideoScene {
  sceneNumber: number;
  description: string;
  video_prompt_en: string;
}

export interface VideoPromptGenerationResult {
  scenes: VideoScene[];
}

// Type for Textbook to Video Generation
export interface TextbookPromptGenerationResult {
  characters: Character[];
  scenes: VideoScene[];
}

// Types for Script Generation (New Feature)
export interface ScriptScene {
  sceneNumber: number;
  scene_title: string; // Tiêu đề ngắn gọn cho phân cảnh
  visual_description: string; // Mô tả hình ảnh (Tiếng Việt)
  dialogue: string; // Lời thoại (Tiếng Việt)
  camera_direction: string; // Chỉ đạo camera (Tiếng Việt)
  duration: string; // Thời lượng (ví dụ: "8s")
  video_prompt_en: string; // Prompt tiếng Anh tối ưu cho Veo 3
}

export interface ScriptGenerationResult {
  title: string;
  characters: Character[];
  scenes: ScriptScene[];
}
