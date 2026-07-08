import React, { useState, useCallback, ChangeEvent, useEffect } from 'react';
import { generatePromptsFromScript, generateScriptFromIdea, regenerateScriptScene, generateScriptFromImage } from './services/geminiService';
import type { PromptGenerationResult, Character, Scene, ScriptGenerationResult, ScriptScene } from './types';

// --- Reusable Components ---

const ProgressBar: React.FC<{ progress: number }> = ({ progress }) => (
  <div className="my-8">
    <div className="w-full bg-slate-700 rounded-full h-4 relative overflow-hidden border border-slate-600">
      <div
        className="absolute top-0 left-0 bg-gradient-to-r from-cyan-400 to-blue-500 h-full rounded-full transition-all duration-300 ease-linear"
        style={{ width: `${progress}%` }}
      ></div>
    </div>
    <p className="text-center text-sm mt-2 font-semibold text-cyan-300">{`Đang xử lý... ${Math.floor(progress)}%`}</p>
  </div>
);

interface CopyButtonProps {
  textToCopy: string;
}

const CopyButton: React.FC<CopyButtonProps> = ({ textToCopy }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [textToCopy]);

  return (
    <button
      onClick={handleCopy}
      className={`absolute top-3 right-3 p-2 rounded-lg transition-all duration-200 ${
        copied
          ? 'bg-green-600 hover:bg-green-700'
          : 'bg-slate-600 hover:bg-slate-500'
      }`}
      aria-label="Copy to clipboard"
    >
      {copied ? (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
        </svg>
      )}
    </button>
  );
};

interface PromptDisplayProps {
  title: string;
  promptText: string;
}

const PromptDisplay: React.FC<PromptDisplayProps> = ({ title, promptText }) => (
    <div className="mt-4">
        <h5 className="text-sm font-semibold text-slate-400 mb-1">{title}</h5>
        <div className="relative bg-slate-900/50 p-4 rounded-md">
            <CopyButton textToCopy={promptText} />
            <p className="text-slate-200 whitespace-pre-wrap font-mono text-sm pr-10">{promptText}</p>
        </div>
    </div>
);


interface CharacterCardProps {
  character: Character;
}

const CharacterCard: React.FC<CharacterCardProps> = ({ character }) => (
  <div className="bg-slate-800 rounded-xl shadow-lg p-6 relative">
    <CopyButton textToCopy={character.description} />
    <h3 className="text-xl font-bold text-cyan-400 mb-3 pr-12">{character.name}</h3>
    <p className="text-slate-300 whitespace-pre-wrap font-mono text-sm">{character.description}</p>
    {character.voice_description && (
       <p className="text-slate-400 whitespace-pre-wrap font-mono text-xs mt-2 pt-2 border-t border-slate-700 italic">Voice: {character.voice_description}</p>
    )}
  </div>
);

interface SceneCardProps {
  scene: Scene;
}

const SceneCard: React.FC<SceneCardProps> = ({ scene }) => (
  <div className="bg-slate-800 rounded-xl shadow-lg p-6">
    <h4 className="text-lg font-semibold text-cyan-400 mb-2">
      Phân cảnh {scene.sceneNumber}
    </h4>
    <p className="text-slate-400 italic mb-4">{scene.description}</p>
    <PromptDisplay title="Prompt (Tiếng Việt)" promptText={scene.prompt} />
    <PromptDisplay title="Prompt (English)" promptText={scene.prompt_en} />
  </div>
);

// --- Component for Script Scene with Edit ---
interface ScriptSceneCardProps {
  scene: ScriptScene;
  onEdit: (sceneNumber: number, request: string) => void;
  isUpdating: boolean;
}

const ScriptSceneCard: React.FC<ScriptSceneCardProps> = ({ scene, onEdit, isUpdating }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editRequest, setEditRequest] = useState('');

  const handleConfirmEdit = () => {
    if (editRequest.trim()) {
      onEdit(scene.sceneNumber, editRequest);
      setIsEditing(false);
      setEditRequest('');
    }
  };

  return (
    <div className={`bg-slate-800 rounded-xl shadow-lg p-6 border-l-4 border-cyan-500 relative transition-opacity ${isUpdating ? 'opacity-50' : 'opacity-100'}`}>
      {isUpdating && (
        <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center z-10 rounded-xl">
           <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-cyan-500"></div>
        </div>
      )}
      
      <div className="flex justify-between items-start mb-2">
        <h4 className="text-lg font-bold text-cyan-400">
          Cảnh {scene.sceneNumber}: <span className="text-white">{scene.scene_title}</span> <span className="text-slate-500 text-sm font-normal">({scene.duration})</span>
        </h4>
        <button 
           onClick={() => setIsEditing(!isEditing)}
           className="text-xs bg-slate-700 hover:bg-slate-600 text-cyan-300 py-1 px-3 rounded transition-colors"
           disabled={isUpdating}
        >
          {isEditing ? 'Hủy bỏ' : 'Chỉnh sửa bằng AI'}
        </button>
      </div>

      {isEditing && (
        <div className="mb-4 bg-slate-700/50 p-4 rounded-lg border border-slate-600">
           <label className="block text-sm font-semibold text-cyan-300 mb-2">Nhập yêu cầu chỉnh sửa:</label>
           <textarea
             value={editRequest}
             onChange={(e) => setEditRequest(e.target.value)}
             placeholder="Ví dụ: Đổi lời thoại thành giận dữ hơn. / Làm trời mưa to hơn. / Quay cận cảnh khuôn mặt."
             className="w-full h-20 p-2 bg-slate-900 border border-slate-600 rounded text-sm text-slate-200 mb-2 focus:ring-1 focus:ring-cyan-500"
           />
           <button 
             onClick={handleConfirmEdit}
             className="bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-bold py-1 px-4 rounded transition-colors"
             disabled={!editRequest.trim()}
           >
             Cập nhật
           </button>
        </div>
      )}
      
      <div className="mb-3">
          <strong className="text-slate-300 text-sm uppercase block mb-1">Hình ảnh:</strong>
          <p className="text-slate-200">{scene.visual_description}</p>
      </div>

      <div className="mb-3 bg-slate-900/30 p-3 rounded border border-slate-700/50">
          <strong className="text-slate-300 text-sm uppercase block mb-1">Lời thoại:</strong>
          <p className="text-cyan-200 italic font-serif">"{scene.dialogue}"</p>
      </div>

      <div className="mb-4">
          <strong className="text-slate-300 text-sm uppercase block mb-1">Camera:</strong>
          <p className="text-yellow-100/80 text-sm">{scene.camera_direction}</p>
      </div>

      <PromptDisplay title="Veo 3 Prompt (English)" promptText={scene.video_prompt_en} />
    </div>
  );
};


// --- Main App Component ---

type GenerationMode = 'image' | 'script' | 'image-to-script';

export default function App() {
  const [script, setScript] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [imageResult, setImageResult] = useState<PromptGenerationResult | null>(null);
  const [scriptResult, setScriptResult] = useState<ScriptGenerationResult | null>(null);
  const [style, setStyle] = useState<string>('Cinematic');
  const [generationMode, setGenerationMode] = useState<GenerationMode>('image');
  const [sceneCount, setSceneCount] = useState<number>(5);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [updatingSceneId, setUpdatingSceneId] = useState<number | null>(null);
  const [customApiKey, setCustomApiKey] = useState<string>('');
  const [savedApiKey, setSavedApiKey] = useState<string>('');
  const [isKeySaved, setIsKeySaved] = useState<boolean>(false);

  useEffect(() => {
    const savedKey = localStorage.getItem('gemini_api_key');
    if (savedKey) {
      setCustomApiKey(savedKey);
      setSavedApiKey(savedKey);
    } else {
      const envKey = process.env.GEMINI_API_KEY || process.env.API_KEY || "";
      if (envKey) {
        setCustomApiKey(envKey);
        setSavedApiKey(envKey);
      }
    }
  }, []);

  const handleApiKeyChange = (e: ChangeEvent<HTMLInputElement>) => {
    setCustomApiKey(e.target.value);
    setIsKeySaved(false);
  };

  const handleSaveApiKey = () => {
    if (customApiKey.trim()) {
      localStorage.setItem('gemini_api_key', customApiKey.trim());
      setSavedApiKey(customApiKey.trim());
      setIsKeySaved(true);
      setTimeout(() => setIsKeySaved(false), 3000);
    } else {
      localStorage.removeItem('gemini_api_key');
      setSavedApiKey('');
    }
  };

  const artStyles = [
    'Cinematic',
    '3D Pixar',
    '2D Animation',
    '3D Cartoon',
    'Anime',
    'Photorealistic',
    'Ảnh thật',
    'Thiên thần'
  ];

  useEffect(() => {
    let timer: number | undefined;
    if (isLoading) {
      setProgress(0); // Start at 0
      timer = window.setInterval(() => {
        setProgress(oldProgress => {
          if (oldProgress >= 95) {
            clearInterval(timer);
            return 95;
          }
          const increment = Math.random() * 10;
          return Math.min(oldProgress + increment, 95);
        });
      }, 500);
    }
    return () => {
      clearInterval(timer);
    };
  }, [isLoading]);

  const handleImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setUploadedImage(reader.result as string);
        setError(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleGenerate = useCallback(async () => {
    const activeKey = customApiKey.trim() || savedApiKey.trim();
    if (!activeKey) {
      setError("Chưa cấu hình API key Gemini. Vui lòng nhập API Key ở ô phía trên và nhấn 'Lưu lại' để tiếp tục.");
      return;
    }
    if (customApiKey !== savedApiKey) {
      setError("Bạn đã thay đổi API Key nhưng chưa nhấn 'Lưu lại'. Vui lòng nhấn 'Lưu lại' trước khi sử dụng.");
      return;
    }

    if (generationMode === 'image-to-script') {
        if (!uploadedImage) {
            setError("Vui lòng tải lên hình ảnh để tạo kịch bản.");
            return;
        }
    } else if (!script.trim()) {
      setError("Vui lòng nhập kịch bản hoặc ý tưởng.");
      return;
    }

    setIsLoading(true);
    setIsGenerating(true);
    setError(null);
    setImageResult(null);
    setScriptResult(null);

    try {
      if (generationMode === 'image') {
        const generatedResult = await generatePromptsFromScript(script, style, customApiKey);
        setImageResult(generatedResult);
      } else if (generationMode === 'script') {
        const generatedResult = await generateScriptFromIdea(script, style, sceneCount, customApiKey);
        setScriptResult(generatedResult);
      } else if (generationMode === 'image-to-script') {
        if (uploadedImage) {
           const generatedResult = await generateScriptFromImage(uploadedImage, script, style, sceneCount, customApiKey);
           setScriptResult(generatedResult);
        }
      }
    } catch (e: any) {
      setError(e.message || "Đã xảy ra lỗi không xác định.");
    } finally {
      setIsLoading(false);
      setProgress(100);
      setTimeout(() => {
        setIsGenerating(false);
      }, 1000);
    }
  }, [script, style, generationMode, sceneCount, uploadedImage, customApiKey]);

  const handleEditScene = useCallback(async (sceneNumber: number, request: string) => {
    if (!scriptResult) return;
    
    setUpdatingSceneId(sceneNumber);
    setError(null);

    try {
       const sceneToEdit = scriptResult.scenes.find(s => s.sceneNumber === sceneNumber);
       if (!sceneToEdit) return;

       const updatedScene = await regenerateScriptScene(sceneToEdit, scriptResult.characters, style, request, customApiKey);
       
       setScriptResult(prev => {
         if (!prev) return null;
         return {
           ...prev,
           scenes: prev.scenes.map(s => s.sceneNumber === sceneNumber ? updatedScene : s)
         };
       });

    } catch (e: any) {
      setError(`Lỗi khi cập nhật cảnh ${sceneNumber}: ${e.message}`);
    } finally {
      setUpdatingSceneId(null);
    }
  }, [scriptResult, style, customApiKey]);
  
  const handleExportPrompts = useCallback(() => {
    let exportText = "";

    if (imageResult) {
        if (imageResult.characters && imageResult.characters.length > 0) {
            exportText += "--- NHÂN VẬT (ADN HÌNH ẢNH) ---\n\n";
            imageResult.characters.forEach(char => {
                exportText += `Tên: ${char.name}\n`;
                exportText += `Mô tả: ${char.description}\n`;
                if (char.voice_description) {
                    exportText += `Giọng nói: ${char.voice_description}\n`;
                }
                exportText += `\n`;
            });
        }
        
        if (imageResult.scenes && imageResult.scenes.length > 0) {
            exportText += "--- CÂU LỆNH ẢNH ---\n\n";
            imageResult.scenes.forEach(scene => {
                exportText += `Phân cảnh ${scene.sceneNumber}:\n`;
                exportText += `Mô tả: ${scene.description}\n`;
                exportText += `Prompt (VN): ${scene.prompt}\n`;
                exportText += `Prompt (EN): ${scene.prompt_en}\n\n`;
            });
        }
    }

    if (scriptResult) {
        exportText += `--- KỊCH BẢN: ${scriptResult.title || 'Kịch bản AI'} ---\n\n`;
        
        if (scriptResult.characters && scriptResult.characters.length > 0) {
            exportText += "--- NHÂN VẬT ---\n\n";
            scriptResult.characters.forEach(char => {
                exportText += `Tên: ${char.name}\n`;
                exportText += `Mô tả: ${char.description}\n`;
                if (char.voice_description) {
                    exportText += `Giọng nói: ${char.voice_description}\n`;
                }
                exportText += `\n`;
            });
        }

        if (scriptResult.scenes && scriptResult.scenes.length > 0) {
            exportText += "--- PHÂN CẢNH ---\n\n";
            scriptResult.scenes.forEach(scene => {
                exportText += `Cảnh ${scene.sceneNumber}: ${scene.scene_title} (${scene.duration})\n`;
                exportText += `Hình ảnh: ${scene.visual_description}\n`;
                exportText += `Lời thoại: ${scene.dialogue}\n`;
                exportText += `Camera: ${scene.camera_direction}\n`;
                exportText += `Video Prompt (EN): ${scene.video_prompt_en}\n\n`;
            });
        }
    }

    const blob = new Blob([exportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'prompts_export.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [imageResult, scriptResult]);

  const exampleScript = `Nhân vật chính là An, một thám tử tư trẻ tuổi ở Sài Gòn năm 2049. An có mái tóc đen ngắn, mặc một chiếc áo khoác da màu nâu sờn cũ và quần jean. Anh ta đang điều tra vụ mất tích của một nhà khoa học. Cảnh 1: An ngồi trong văn phòng bừa bộn của mình lúc nửa đêm, mưa rơi ngoài cửa sổ, ánh sáng từ màn hình máy tính chiếu lên khuôn mặt đầy suy tư của anh. Cảnh 2: An gặp một nhân chứng bí ẩn, một cô gái tên Linh, trong một con hẻm nhỏ được chiếu sáng bằng đèn neon. Linh mặc một chiếc váy màu xanh đậm và có ánh mắt cảnh giác.`;


  return (
    <div className="min-h-screen bg-slate-900 font-sans text-slate-200 relative">
      <p className="absolute top-4 right-4 text-slate-500 text-sm">Tác giả: Thầy. Võ Châu Thanh</p>
      <main className="max-w-4xl mx-auto p-4 md:p-8">
        <header className="text-center mb-10">
          <h1 className="text-4xl md:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-600 mb-2">
            Trình Tạo Kịch Bản Hình Ảnh & Video AI
          </h1>
          <p className="text-slate-400 text-lg">
            Biến kịch bản, ý tưởng, hoặc hình ảnh của bạn thành câu lệnh AI chi tiết.
          </p>
        </header>

        <div className={`rounded-xl shadow-2xl p-6 mb-6 border transition-colors ${(!customApiKey || customApiKey !== savedApiKey) ? 'bg-red-900/20 border-red-500' : 'bg-slate-800/50 border-slate-700'}`}>
          {(!customApiKey || customApiKey !== savedApiKey) && (
            <div className="mb-4 p-4 bg-red-500/20 border border-red-500 rounded-lg">
              <h3 className="text-xl font-bold text-red-400 uppercase">⚠️ Yêu cầu nhập và lưu API Key</h3>
              <p className="text-red-200 mt-1 text-base">Bạn chưa nhập hoặc chưa lưu Gemini API Key. Vui lòng nhập API Key và nhấn "Lưu lại" để có quyền sử dụng ứng dụng.</p>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm font-semibold mb-2 text-cyan-300">
            Gemini API Key (Bắt buộc):
            {customApiKey && customApiKey === savedApiKey ? (
              <span className="flex items-center text-green-400 bg-green-400/10 px-2 py-0.5 rounded text-xs border border-green-400/30">
                <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
                Đã lưu
              </span>
            ) : (
              <span className="flex items-center text-red-400 bg-red-400/10 px-2 py-0.5 rounded text-xs border border-red-400/30">
                <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                Chưa lưu
              </span>
            )}
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              value={customApiKey}
              onChange={handleApiKeyChange}
              placeholder="Nhập API Key của bạn (bắt đầu bằng AIza...)"
              className="flex-1 p-3 bg-slate-900 border border-slate-600 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 transition-colors text-slate-200"
            />
            <button
              onClick={handleSaveApiKey}
              className="px-6 py-3 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-lg transition-colors whitespace-nowrap shadow-lg"
            >
              Lưu lại
            </button>
          </div>
          {isKeySaved && <p className="text-green-400 text-sm mt-2 font-medium">✓ Đã lưu API Key thành công!</p>}
          <p className="text-xs text-slate-500 mt-2">
            API Key được lưu trữ an toàn trên trình duyệt của bạn và chỉ được sử dụng để gọi API Google Gemini. 
            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:text-cyan-300 hover:underline ml-1">
              Nhấn vào đây để lấy API Key miễn phí.
            </a>
          </p>
        </div>

        <div className="bg-slate-800/50 rounded-xl shadow-2xl p-6 mb-10 border border-slate-700">
          <div className="mb-6">
            <label className="block text-lg font-semibold mb-3 text-cyan-300">
              1. Chọn chế độ:
            </label>
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-700 p-1">
                 {(['image', 'script', 'image-to-script'] as GenerationMode[]).map(mode => (
                    <button
                        key={mode}
                        onClick={() => {
                          setGenerationMode(mode);
                          setError(null);
                          setScript(''); // Clear script on mode change
                          setUploadedImage(null); // Also clear image
                        }}
                        disabled={isLoading}
                        className={`flex-grow md:flex-grow-0 px-4 py-2.5 text-sm font-semibold rounded-md transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-700 focus:ring-cyan-500 ${
                            generationMode === mode
                                ? 'bg-cyan-500 text-white shadow'
                                : 'text-slate-300 hover:bg-slate-600/50'
                        }`}
                    >
                       {mode === 'image' ? 'Tạo Prompt Ảnh' : 
                        mode === 'script' ? 'Tạo Kịch Bản' :
                        'Ảnh sang Kịch Bản'
                       }
                    </button>
                 ))}
            </div>
          </div>
          
          {(generationMode === 'image' || generationMode === 'script' || generationMode === 'image-to-script') && (
            <div className="mb-6">
              <label htmlFor="script-input" className="block text-lg font-semibold mb-3 text-cyan-300">
                2. Nhập {generationMode === 'script' ? 'ý tưởng câu chuyện' : generationMode === 'image-to-script' ? 'ý tưởng bổ sung (Tùy chọn)' : 'kịch bản, ý tưởng hoặc yêu cầu'}:
              </label>
              <textarea
                id="script-input"
                value={script}
                onChange={(e) => setScript(e.target.value)}
                placeholder={
                  generationMode === 'script' ? "Ví dụ: Một câu chuyện về tình bạn giữa một cậu bé và một robot cũ bị bỏ quên trong rừng..." : 
                  generationMode === 'image-to-script' ? "Ví dụ: Thêm một nhân vật phản diện xuất hiện ở cuối. Hoặc: Tập trung vào hành trình tìm kiếm kho báu." :
                  exampleScript
                }
                className="w-full h-48 p-4 bg-slate-900 border border-slate-600 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 transition-colors text-slate-200 placeholder-slate-500"
                disabled={isLoading}
              />
            </div>
          )}

          {generationMode === 'image-to-script' && (
             <div className="mb-6">
                <label className="block text-lg font-semibold mb-3 text-cyan-300">
                    3. Tải lên hình ảnh (Bắt buộc):
                </label>
                <div className="flex flex-col gap-4">
                    <div className="flex items-center gap-4">
                        <input
                            type="file"
                            id="image-upload"
                            accept="image/png, image/jpeg, image/webp"
                            onChange={handleImageUpload}
                            className="hidden"
                            disabled={isLoading}
                        />
                        <label htmlFor="image-upload" className="flex-grow cursor-pointer bg-slate-700 text-slate-200 font-semibold py-3 px-6 rounded-lg hover:bg-slate-600 focus:outline-none focus:ring-4 focus:ring-slate-500/50 transition-colors duration-200 text-center">
                           {uploadedImage ? 'Thay đổi ảnh' : 'Chọn ảnh'}
                        </label>
                        {uploadedImage && <img src={uploadedImage} alt="Preview" className="w-24 h-24 object-cover rounded-lg border-2 border-slate-600" />}
                    </div>
                </div>
            </div>
          )}

          {(generationMode === 'script' || generationMode === 'image-to-script') && (
             <div className="mt-6">
                <label htmlFor="scene-count-slider" className="block text-lg font-semibold mb-3 text-cyan-300">
                    {generationMode === 'script' ? '3.' : '4.'} Chọn số lượng phân cảnh (mỗi cảnh ~8 giây):
                </label>
                <div className="flex items-center gap-4">
                    <input
                        id="scene-count-slider"
                        type="range"
                        min="1"
                        max="20"
                        step="1"
                        value={sceneCount}
                        onChange={(e) => setSceneCount(Number(e.target.value))}
                        disabled={isLoading}
                        className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-800 focus:ring-cyan-500 thumb:bg-cyan-400 disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                    <span className="font-semibold text-cyan-400 w-32 text-center bg-slate-700/50 py-1 px-2 rounded-md">
                        {sceneCount} cảnh
                    </span>
                </div>
            </div>
          )}

          <div className="mt-6">
            <label className="block text-lg font-semibold mb-3 text-cyan-300">
              {
                generationMode === 'image' ? '3.' :
                generationMode === 'script' ? '4.' :
                '5.'
              } Chọn phong cách nghệ thuật:
            </label>
            <div className="flex flex-wrap gap-3">
              {artStyles.map((artStyle) => (
                <button
                  key={artStyle}
                  onClick={() => setStyle(artStyle)}
                  disabled={isLoading}
                  className={`px-4 py-2 rounded-lg font-semibold transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-800 focus:ring-cyan-500 ${
                    style === artStyle
                      ? 'bg-cyan-500 text-white shadow-lg'
                      : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  {artStyle}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-6 border-t border-slate-700 flex flex-col sm:flex-row gap-4">
             <button
              onClick={handleGenerate}
              disabled={isLoading}
              className="w-full sm:w-auto flex-grow bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold py-3 px-6 rounded-lg hover:from-cyan-600 hover:to-blue-700 focus:outline-none focus:ring-4 focus:ring-cyan-500/50 transform hover:scale-105 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
            >
              {isLoading ? 'Đang xử lý...' : `Tạo câu lệnh`}
            </button>
             <button
              onClick={() => setScript(exampleScript)}
              disabled={isLoading || generationMode === 'script' || generationMode === 'image-to-script'}
              className="w-full sm:w-auto bg-slate-700 text-slate-200 font-semibold py-3 px-6 rounded-lg hover:bg-slate-600 focus:outline-none focus:ring-4 focus:ring-slate-500/50 transition-colors duration-200 disabled:opacity-50"
            >
              Dùng thử kịch bản mẫu
            </button>
          </div>
        </div>

        {isGenerating && <ProgressBar progress={progress} />}
        
        {error && !isGenerating && (
          <div className="bg-red-900/50 border border-red-700 text-red-300 p-4 rounded-lg text-center">
            <strong>Lỗi:</strong> {error}
          </div>
        )}

        {/* --- RESULTS SECTION --- */}
        {!isGenerating && (imageResult || scriptResult) && (
          <div className="space-y-12">
            <div className="flex justify-end mb-4">
                <button
                    onClick={handleExportPrompts}
                    className="bg-green-600 hover:bg-green-500 text-white font-bold py-2 px-6 rounded-lg shadow-lg flex items-center gap-2 transition-colors"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Xuất ra câu lệnh (TXT)
                </button>
            </div>

            {/* Character Descriptions */}
            {(imageResult?.characters || scriptResult?.characters) && (imageResult?.characters.length > 0 || scriptResult?.characters) && (
              <div>
                <h2 className="text-3xl font-bold mb-6 pb-2 border-b-2 border-cyan-700 text-cyan-300">
                  Mô tả Nhân vật (ADN Hình ảnh)
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {(imageResult?.characters || scriptResult?.characters || []).map((char, index) => (
                    <CharacterCard key={index} character={char} />
                  ))}
                </div>
              </div>
            )}

            {/* Image Scenes */}
            {imageResult?.scenes && imageResult.scenes.length > 0 && (
              <div>
                <h2 className="text-3xl font-bold mb-6 pb-2 border-b-2 border-cyan-700 text-cyan-300">
                  Phân cảnh & Câu lệnh Ảnh
                </h2>
                <div className="space-y-6">
                  {imageResult.scenes.map((scene) => (
                    <SceneCard key={scene.sceneNumber} scene={scene} />
                  ))}
                </div>
              </div>
            )}

             {/* Script Scenes (New) */}
            {scriptResult?.scenes && scriptResult.scenes.length > 0 && (
              <div>
                <h2 className="text-3xl font-bold mb-6 pb-2 border-b-2 border-cyan-700 text-cyan-300">
                  {scriptResult.title || "Kịch bản Chi tiết"}
                </h2>
                <div className="space-y-6">
                  {scriptResult.scenes.map((scene) => (
                    <ScriptSceneCard 
                       key={scene.sceneNumber} 
                       scene={scene} 
                       onEdit={handleEditScene}
                       isUpdating={updatingSceneId === scene.sceneNumber}
                    />
                  ))}
                </div>
              </div>
            )}

          </div>
        )}
      </main>
      <footer className="text-center p-4 mt-8 text-slate-500 text-sm">
        <p>Được xây dựng với React, Tailwind CSS và Gemini API.</p>
      </footer>
    </div>
  );
}