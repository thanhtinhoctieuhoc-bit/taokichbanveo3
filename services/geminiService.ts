import { GoogleGenAI, Type } from "@google/genai";
import { PromptGenerationResult, VideoPromptGenerationResult, TextbookPromptGenerationResult, ScriptGenerationResult, ScriptScene, Character } from '../types';

const getAIClient = (customApiKey?: string) => {
  const key = customApiKey || process.env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!key) {
    throw new Error("Chưa cấu hình API key Gemini. Vui lòng cấu hình VITE_GEMINI_API_KEY hoặc GEMINI_API_KEY trong file .env hoặc nhập ở ô phía trên.");
  }
  return new GoogleGenAI({ apiKey: key });
};

function handleGeminiError(error: any): never {
  console.error("Lỗi Gemini:", error);
  const errMsg = error?.message || String(error);
  if (errMsg.includes("403") || errMsg.toLowerCase().includes("permission_denied") || errMsg.toLowerCase().includes("permission denied")) {
    throw new Error("API key chưa có quyền truy cập model này hoặc chưa cấu hình đúng. Vui lòng kiểm tra API key trong Google AI Studio.");
  }
  if (errMsg.toLowerCase().includes("api key not found") || errMsg.toLowerCase().includes("invalid api key")) {
    throw new Error("Chưa cấu hình API key Gemini hoặc API Key không hợp lệ. Vui lòng kiểm tra lại.");
  }
  throw error;
}

// Common Safety Settings to prevent aggressive blocking
const safetySettings = [
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
];

// --- SCHEMA FOR IMAGE PROMPTS ---
const imageResponseSchema = {
  type: Type.OBJECT,
  properties: {
    characters: {
      type: Type.ARRAY,
      description: "Danh sách các nhân vật chính và mô tả chi tiết của họ.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: "Tên của nhân vật." },
          description: { type: Type.STRING, description: "Mô tả ngoại hình và trang phục cực kỳ chi tiết bằng ngôn ngữ tự nhiên để đảm bảo tính nhất quán 100% giữa các ảnh. Không sử dụng mã màu (hex codes) hay mã định danh." },
          voice_description: { type: Type.STRING, description: "Mô tả chi tiết về giọng nói của nhân vật BẰNG TIẾNG ANH (ví dụ: 'a deep male voice', 'soft Southern Vietnamese accent from Saigon') để đảm bảo tính nhất quán về âm thanh khi cần." }
        },
        required: ["name", "description"],
      }
    },
    scenes: {
      type: Type.ARRAY,
      description: "Danh sách các phân cảnh đã được phân tích từ kịch bản.",
      items: {
        type: Type.OBJECT,
        properties: {
          sceneNumber: { type: Type.INTEGER, description: "Số thứ tự của phân cảnh." },
          description: { type: Type.STRING, description: "Mô tả ngắn gọn về những gì xảy ra trong phân cảnh này." },
          prompt: { type: Type.STRING, description: "Câu lệnh chi tiết, hoàn chỉnh BẰNG TIẾNG VIỆT để tạo ảnh cho phân cảnh này." },
          prompt_en: { type: Type.STRING, description: "Câu lệnh chi tiết, hoàn chỉnh BẰNG TIẾNG ANH, được tối ưu hóa cho các trình tạo ảnh AI quốc tế." }
        },
        required: ["sceneNumber", "description", "prompt", "prompt_en"],
      }
    }
  },
  required: ["characters", "scenes"],
};

// --- SCHEMA FOR VIDEO PROMPTS ---
const videoResponseSchema = {
  type: Type.OBJECT,
  properties: {
    scenes: {
      type: Type.ARRAY,
      description: "Danh sách các phân cảnh được phân tích từ kịch bản để tạo video.",
      items: {
        type: Type.OBJECT,
        properties: {
          sceneNumber: { type: Type.INTEGER, description: "Số thứ tự của phân cảnh." },
          description: { type: Type.STRING, description: "Mô tả ngắn gọn về những gì xảy ra trong phân cảnh video này." },
          video_prompt_en: { type: Type.STRING, description: "Một câu lệnh video duy nhất, chi tiết, BẰNG TIẾNG ANH, được tối ưu hóa cho các mô hình text-to-video như Veo. Câu lệnh này phải mô tả hành động, chuyển động, và chi tiết máy ảnh." }
        },
        required: ["sceneNumber", "description", "video_prompt_en"],
      }
    }
  },
  required: ["scenes"],
};

// --- SCHEMA FOR SCRIPT GENERATION ---
const scriptResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "Tiêu đề hấp dẫn cho kịch bản." },
    characters: {
      type: Type.ARRAY,
      description: "Danh sách nhân vật với mô tả chi tiết để đảm bảo tính nhất quán.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: "Tên nhân vật." },
          description: { type: Type.STRING, description: "Mô tả chi tiết ngoại hình (tóc, mắt, mũi, miệng, trang phục, v.v.) bằng Tiếng Việt." },
          voice_description: { type: Type.STRING, description: "Mô tả giọng nói bằng Tiếng Anh (ví dụ: 'a deep male voice', 'soft Southern Vietnamese accent from Saigon'). CỰC KỲ QUAN TRỌNG: Nếu yêu cầu giọng vùng miền Việt Nam, phải dịch chuẩn xác sang tiếng Anh để AI nhận diện." }
        },
        required: ["name", "description", "voice_description"]
      }
    },
    scenes: {
      type: Type.ARRAY,
      description: "Danh sách các phân cảnh kịch bản.",
      items: {
        type: Type.OBJECT,
        properties: {
          sceneNumber: { type: Type.INTEGER, description: "Số thứ tự cảnh." },
          scene_title: { type: Type.STRING, description: "Tiêu đề ngắn gọn, súc tích tóm tắt nội dung chính của cảnh này (ví dụ: 'Cuộc gặp gỡ dưới mưa', 'An phát hiện manh mối')." },
          visual_description: { type: Type.STRING, description: "Mô tả chi tiết những gì diễn ra trong cảnh bằng Tiếng Việt." },
          dialogue: { type: Type.STRING, description: "Lời thoại chi tiết cho các nhân vật trong cảnh này." },
          camera_direction: { type: Type.STRING, description: "Chỉ đạo máy quay (Góc máy, chuyển động) bằng Tiếng Việt." },
          duration: { type: Type.STRING, description: "Thời lượng ước tính, ví dụ '8 giây'." },
          video_prompt_en: { type: Type.STRING, description: "Prompt tiếng Anh đầy đủ để tạo video Veo 3 cho cảnh này. Phải bao gồm mô tả nhân vật, hành động, lời thoại (cho lip-sync), thông số máy ảnh, và ĐẶC BIỆT PHẢI CÓ mô tả giọng nói (ví dụ: 'soft Southern Vietnamese accent from Saigon') nếu nhân vật có thoại." }
        },
        required: ["sceneNumber", "scene_title", "visual_description", "dialogue", "camera_direction", "duration", "video_prompt_en"]
      }
    }
  },
  required: ["title", "characters", "scenes"]
};

// --- SCHEMA FOR SINGLE SCRIPT SCENE EDIT ---
const singleScriptSceneSchema = {
  type: Type.OBJECT,
  properties: {
      sceneNumber: { type: Type.INTEGER, description: "Giữ nguyên số thứ tự cảnh cũ." },
      scene_title: { type: Type.STRING, description: "Tiêu đề ngắn gọn mới của cảnh (nếu nội dung thay đổi)." },
      visual_description: { type: Type.STRING, description: "Mô tả hình ảnh (Tiếng Việt) đã chỉnh sửa." },
      dialogue: { type: Type.STRING, description: "Lời thoại (Tiếng Việt) đã chỉnh sửa." },
      camera_direction: { type: Type.STRING, description: "Chỉ đạo camera (Tiếng Việt) đã chỉnh sửa." },
      duration: { type: Type.STRING, description: "Thời lượng (ví dụ: '8s')." },
      video_prompt_en: { type: Type.STRING, description: "Prompt tiếng Anh đầy đủ và đã cập nhật cho Veo 3." }
  },
  required: ["sceneNumber", "scene_title", "visual_description", "dialogue", "camera_direction", "duration", "video_prompt_en"]
};

// --- NEW SCHEMA FOR TEXTBOOK PROMPTS ---
const textbookResponseSchema = {
  type: Type.OBJECT,
  properties: {
    characters: {
      type: Type.ARRAY,
      description: "Danh sách các nhân vật chính và mô tả chi tiết 'ADN hình ảnh' và 'ADN giọng nói' của họ dựa trên hình minh họa gốc.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: "Tên của nhân vật." },
          description: { type: Type.STRING, description: "Mô tả ngoại hình và trang phục cực kỳ chi tiết BẰNG TIẾNG ANH để đảm bảo tính nhất quán 100%. Mô tả này là 'ADN hình ảnh' của nhân vật." },
          voice_description: { type: Type.STRING, description: "Mô tả chi tiết giọng nói của nhân vật BẰNG TIẾNG ANH (ví dụ: 'a warm, grandfatherly voice', 'soft Southern Vietnamese accent from Saigon') để đảm bảo tính nhất quán về âm thanh. Đây là 'ADN giọng nói'." }
        },
        required: ["name", "description", "voice_description"],
      }
    },
    scenes: {
      type: Type.ARRAY,
      description: "Danh sách các phân cảnh video được phân tích từ câu chuyện trong sách.",
      items: {
        type: Type.OBJECT,
        properties: {
          sceneNumber: { type: Type.INTEGER, description: "Số thứ tự của phân cảnh." },
          description: { type: Type.STRING, description: "Mô tả ngắn gọn về những gì xảy ra trong phân cảnh video này." },
          video_prompt_en: { type: Type.STRING, description: "Một câu lệnh video duy nhất, chi tiết, BẰNG TING ANH, được tối ưu hóa cho các mô hình text-to-video. Nếu có lời thoại Tiếng Việt trong sách, câu lệnh phải bao gồm nguyên văn lời thoại đó và giọng nói nhất quán của nhân vật, đồng thời chỉ thị rõ cho AI không hiển thị văn bản hoặc phụ đề trong video." }
        },
        required: ["sceneNumber", "description", "video_prompt_en"],
      }
    }
  },
  required: ["characters", "scenes"],
};

// --- UTILITY FUNCTION FOR API CALL ---
async function callGeminiApi<T>(ai: GoogleGenAI, prompt: string, schema: object): Promise<T> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: schema,
        safetySettings: safetySettings,
      },
    });

    const text = response.text;
    if (!text) {
        const finishReason = response.candidates?.[0]?.finishReason;
        if (finishReason === 'SAFETY') {
             throw new Error("Nội dung bị chặn do vi phạm chính sách an toàn. Hãy thử điều chỉnh nội dung.");
        }
        throw new Error(`Phản hồi không hợp lệ từ API. Finish Reason: ${finishReason || 'Unknown'}`);
    }
    
    const cleanedJsonText = text.trim().replace(/^```json\s*/, '').replace(/```$/, '');
    const parsedJson = JSON.parse(cleanedJsonText);
    return parsedJson as T;

  } catch (error: any) {
    if (error instanceof Error && error.message.includes('JSON')) {
        throw new Error("API đã trả về một định dạng không hợp lệ. Vui lòng thử thay đổi kịch bản một chút.");
    }
    handleGeminiError(error);
  }
}

// --- IMAGE PROMPT GENERATION ---
export async function generatePromptsFromScript(script: string, style: string, customApiKey?: string): Promise<PromptGenerationResult> {
  const ai = getAIClient(customApiKey);
  const fullPrompt = `
    KỊCH BẢN CỦA NGƯỜI DÙNG:
    ---
    ${script}
    ---
    
    PHONG CÁCH NGHỆ THUẬT YÊU CẦU: ${style}

    NHIỆM VỤ CỦA BẠN:
    Bạn là một chuyên gia kỹ thuật tạo câu lệnh (prompt engineering) cho các AI tạo hình ảnh (như Midjourney, DALL-E 3, Gemini). Hãy phân tích kịch bản được cung cấp và tạo ra một đối tượng JSON dựa trên schema đã cho. Ưu tiên hàng đầu là ĐẢM BẢO TÍNH NHẤT QUÁN 100% CỦA NHÂN VẬT thông qua miêu tả chi tiết bằng ngôn ngữ tự nhiên.

    HƯỚNG DẪN CHI TIẾT:
    1.  **Xác định Nhân vật & Tạo "ADN" Hình ảnh:**
        *   Đọc kịch bản và xác định các nhân vật chính.
        *   Đối với mỗi nhân vật, tạo một "bảng mô tả" siêu chi tiết trong trường 'description'. Bảng mô tả này là "ADN" hình ảnh của nhân vật và phải được tuân thủ tuyệt đối.
        *   Mô tả phải bao gồm các chi tiết không thể thay đổi, sử dụng từ ngữ miêu tả thay vì mã code.
        *   **Ví dụ:** "An - thám tử tư trẻ tuổi, khuôn mặt góc cạnh, mắt một mí màu nâu sẫm, nốt ruồi nhỏ gò má phải, tóc đen ngắn, mặc áo khoác da màu nâu sờn cũ có vết rách nhỏ trên vai phải và quần jean".

    2.  **Phân tích thành các Phân cảnh:** Chia kịch bản thành các phân cảnh trực quan, hợp lý. Mỗi cảnh là một khoảnh khắc duy nhất có thể được ghi lại trong một hình ảnh.

    3.  **Tạo Câu lệnh Song ngữ cho Phân cảnh:** Đối với mỗi cảnh, viết 2 câu lệnh (một tiếng Việt trong 'prompt', một tiếng Anh trong 'prompt_en').
        *   **CỰC KỲ QUAN TRỌNG VỀ TÍNH NHẤT QUÁN:** Để đảm bảo nhân vật giống hệt nhau giữa các cảnh, MỖI câu lệnh cho một cảnh có nhân vật phải BAO GỒM TOÀN BỘ mô tả chi tiết ("ADN" Hình ảnh) của nhân vật đó.
        *   **Cấu trúc câu lệnh gợi ý:** \`(Toàn bộ mô tả chi tiết của nhân vật), [Mô tả hành động và bối cảnh của phân cảnh], [Phong cách nghệ thuật], [Ánh sáng], [Chi tiết máy ảnh]\`.
        *   **YÊU CẦU PHONG CÁCH:** Phần [Phong cách nghệ thuật] PHẢI tích hợp các từ khóa và mô tả phù hợp với phong cách đã chọn ở trên: "${style}".
        *   Câu lệnh tiếng Anh ('prompt_en') phải là bản dịch và tối ưu hóa chuyên nghiệp của câu lệnh tiếng Việt, sử dụng các thuật ngữ kỹ thuật phổ biến trong cộng đồng AI art quốc tế.

    4.  **Định dạng Đầu ra:** Cung cấp đầu ra cuối cùng dưới dạng một đối tượng JSON hợp lệ, khớp với schema. Không thêm bất kỳ văn bản nào trước hoặc sau đối tượng JSON.
  `;

  const result = await callGeminiApi<PromptGenerationResult>(ai, fullPrompt, imageResponseSchema);
  if (!result.characters || !result.scenes) {
      throw new Error("Phản hồi JSON không hợp lệ từ API.");
  }
  return result;
}


// --- VIDEO PROMPT GENERATION ---
export async function generateVideoPromptsFromScript(script: string, style: string, duration: number, customApiKey?: string): Promise<VideoPromptGenerationResult> {
  const ai = getAIClient(customApiKey);
  const durationInstruction = duration > 0
    ? `TỔNG THỜI LƯỢNG VIDEO MONG MUỐN: ${duration} giây.

    NHIỆM VỤ CỦA BẠN:
    Bạn là một đạo diễn AI và chuyên gia tạo câu lệnh (prompt engineering) cho các mô hình AI tạo video (như Veo). Hãy phân tích kịch bản và tạo ra các câu lệnh video BẰNG TIẾNG ANH chi tiết cho từng phân cảnh. Mục tiêu là tạo ra các đoạn video ngắn có tính điện ảnh, chuyển động và nhất quán tuyệt đối về nhân vật (cả hình ảnh và giọng nói).

    HƯỚNG DẪN CHI TIẾT:
    1.  **Phân tích Thời lượng:**
        *   **CỰC KỲ QUAN TRỌNG:** Dựa vào "TỔNG THỜI LƯỢNG VIDEO MONG MUỐN" là **${duration} giây**, hãy xác định số lượng cảnh quay (shots) cần thiết.
        *   Giả sử mỗi cảnh quay bạn tạo ra sẽ có độ dài trung bình từ 4 đến 6 giây. Hãy tính toán để tạo ra số lượng cảnh quay hợp lý để đạt được tổng thời lượng đó. Ví dụ, với 30 giây, bạn cần tạo khoảng 5-7 cảnh quay.`
    : `TỔNG THỜI LƯỢNG VIDEO MONG MUỐN: Do AI tự động quyết định.

    NHIỆM VỤ CỦA BẠN:
    Bạn là một đạo diễn AI và chuyên gia tạo câu lệnh (prompt engineering) cho các mô hình AI tạo video (như Veo). Hãy phân tích kịch bản và tạo ra các câu lệnh video BẰNG TIẾNG ANH chi tiết cho từng phân cảnh. Mục tiêu là tạo ra các đoạn video ngắn có tính điện ảnh, chuyển động và nhất quán tuyệt đối về nhân vật (cả hình ảnh và giọng nói).

    HƯỚND DẪN CHI TIẾT:
    1.  **Phân tích Thời lượng (AI-Powered):**
        *   **CỰC KỲ QUAN TRỌNG:** Hãy đọc và hiểu sâu sắc toàn bộ kịch bản. Dựa trên nội dung, nhịp độ và cảm xúc của câu chuyện, hãy TỰ ĐỘNG quyết định tổng thời lượng video và số lượng cảnh quay (shots) hợp lý nhất.
        *   Mục tiêu là tạo ra một video có nhịp độ tốt, không quá nhanh cũng không quá chậm.
        *   Gợi ý: Mỗi cảnh quay nên có độ dài trung bình từ 4 đến 6 giây. Hãy tạo ra số lượng cảnh quay phù hợp để kể câu chuyện một cách trọn vẹn.`;

  const fullPrompt = `
    KỊCH BẢN CỦA NGƯỜI DÙNG:
    ---
    ${script}
    ---
    
    PHONG CÁCH HÌNH ẢNH YÊU CẦU: ${style}
    ${durationInstruction}

    2.  **Xác định Nhân vật & Duy trì Tính nhất quán 100% (Hình ảnh & Âm thanh):**
        *   Đọc kịch bản và xác định các nhân vật chính.
        *   Đối với mỗi nhân vật, tạo một "ADN Hình ảnh" SIÊU CHI TIẾT. Mô tả này là BẮT BUỘC và phải bao gồm chính xác 8 điểm sau để đảm bảo tính nhất quán 100%:
            1.  **Hình dáng khuôn mặt (Face shape):** Dạng khuôn (tròn, trái xoan, vuông), cằm, gò má, tỷ lệ. Ví dụ: "Khuôn mặt trái xoan, gò má hơi cao, cằm tròn mềm mại."
            2.  **Mắt (Eyes):** Hình dạng (tròn, hạnh nhân), kích thước, màu mắt, lông mi, chân mày, biểu cảm mặc định. Ví dụ: "Đôi mắt tròn to màu nâu hổ phách, ánh nhìn trong sáng, lông mi dài cong nhẹ."
            3.  **Mũi (Nose):** Dáng (nhỏ, cao, thẳng). Ví dụ: "Mũi nhỏ thanh, dáng thẳng tự nhiên."
            4.  **Miệng & môi (Mouth & Lips):** Dáng môi (mỏng, đầy đặn), màu môi, góc miệng. Ví dụ: "Đôi môi hồng nhạt, dáng trái tim, khóe môi hơi cong lên."
            5.  **Tai (Ears):** Kích thước, dáng (áp sát, vểnh). Ví dụ: "Đôi tai nhỏ áp sát."
            6.  **Tóc (Hair):** Màu, kiểu, độ dài, kiểu mái, chất liệu. Ví dụ: "Tóc nâu hạt dẻ, dài ngang vai, mái bằng, chất tóc mượt."
            7.  **Màu da & chi tiết nhận dạng:** Màu da (sáng, ngăm), nốt ruồi, tàn nhang, má hồng, lúm đồng tiền. Ví dụ: "Làn da sáng ấm, má ửng hồng, có lúm đồng tiền bên phải."
            8.  **Biểu cảm & thần thái tổng thể:** Thần thái mặc định (thân thiện, thông minh), tư thế. Ví dụ: "Khuôn mặt thân thiện, ánh mắt tự tin."
        *   Tạo một mô tả giọng nói ("ADN Giọng nói") CỰC KỲ chi tiết BẰNG TIẾNG ANH cho mỗi nhân vật (ví dụ: 'a deep, resonant male voice with a calm tone', 'a cheerful, high-pitched young female voice'). Giọng nói này phải được giữ NGUYÊN cho nhân vật đó trong suốt video.
        *   **CỰC KỲ QUAN TRỌNG VỀ GIỌNG NÓI:** Nếu kịch bản yêu cầu giọng vùng miền cụ thể (ví dụ: giọng miền Nam, giọng Sài Gòn, giọng Hà Nội), bạn PHẢI dịch sang tiếng Anh một cách rõ ràng trong phần mô tả giọng nói để AI tạo video hiểu được. Ví dụ: "giọng miền Nam" -> "soft Southern Vietnamese accent from Saigon", "giọng Hà Nội" -> "Northern Vietnamese accent from Hanoi".
        *   **CỰC KỲ QUAN TRỌNG:** Trong MỖI câu lệnh video ('video_prompt_en') có nhân vật, hãy BAO GỒM TOÀN BỘ "ADN Hình ảnh" (dựa trên 8 điểm trên) và "ADN Giọng nói" của họ để đảm bảo tính nhất quán tuyệt đối.

    3.  **Phân tích thành các Cảnh quay Video:** Chia kịch bản thành các cảnh quay (shots) hợp lý dựa trên số lượng đã tính toán ở bước 1. Mỗi cảnh là một hành động hoặc một khoảnh khắc có thể được ghi lại trong một đoạn video ngắn.

    4.  **Tạo Câu lệnh Video (Tiếng Anh):** Đối với mỗi cảnh, tạo MỘT câu lệnh 'video_prompt_en'.
        *   **Bắt buộc bằng Tiếng Anh:** Câu lệnh phải hoàn toàn bằng tiếng Anh để tối ưu cho các mô hình AI video.
        *   **Xử lý Lời thoại (CỰC KỲ QUAN TRỌNG):**
            *   Nếu kịch bản có lời thoại (ví dụ: An: "Trời mưa to quá."), bạn BẮT BUỘC phải đưa NGUYÊN VĂN lời thoại đó vào trong câu lệnh video, cùng với "ADN Giọng nói" của nhân vật, để AI tạo ra chuyển động môi và âm thanh chính xác.
            *   Tuy nhiên, phải chỉ thị rõ ràng cho AI **KHÔNG ĐƯỢC HIỂN THỊ CHỮ VIẾT HOẶC PHỤ ĐỀ** trong video.
            *   **Mẫu câu lệnh:** \`...the character says "[Nguyên văn lời thoại ở đây]" in their consistent voice ([ADN Giọng nói ở đây]), their lips moving in sync. (Important: DO NOT render text or subtitles on the video).\`
            *   **Ví dụ:** \`An says "Trời mưa to quá" in his deep, resonant voice, his lips moving naturally. (Important: DO NOT render text or subtitles on the video).\`
        *   **Mô tả Chuyển động:** Mô tả rõ hành động của nhân vật, sự di chuyển của vật thể, hoặc sự thay đổi của môi trường.
        *   **Chi tiết Máy ảnh (Bắt buộc):** Luôn bao gồm các thuật ngữ điện ảnh để điều khiển cảnh quay (Loại Cú máy, Góc máy, Chuyển động Máy).
        *   **Tích hợp Phong cách:** Kết hợp các từ khóa mô tả phong cách hình ảnh "${style}" vào câu lệnh.
        *   **Cấu trúc câu lệnh gợi ý:** \`([Full detailed 8-point character description]), [action and movement description], [environment details], says "[Dialogue text]" in their consistent voice ([Detailed Voice Description]), their lips moving in sync (Important: DO NOT render text or subtitles on the video), [camera shot, angle, and movement], in the style of ${style}, cinematic lighting, 8k, high detail.\`
        *   **Ví dụ:** \`(An, a young private detective with an oval face, sharp features, dark brown single-lidded eyes, short black hair, wearing a worn-out brown leather jacket and jeans), looks at the screen with a determined expression and says "I have to find him." in his deep, thoughtful voice, his lips moving in sync with the words (Important: DO NOT render text or subtitles on the video), slow dolly in on his face, low angle shot, in the style of Cinematic, dramatic lighting, 8k.\`

    5.  **Định dạng Đầu ra:** Cung cấp đầu ra cuối cùng dưới dạng một đối tượng JSON hợp lệ, khớp với schema. Không thêm bất kỳ văn bản nào trước hoặc sau đối tượng JSON.
  `;

  const result = await callGeminiApi<VideoPromptGenerationResult>(ai, fullPrompt, videoResponseSchema);
  if (!result.scenes) {
      throw new Error("Phản hồi JSON không hợp lệ từ API.");
  }
  return result;
}

// --- SCRIPT GENERATION (NEW) ---
export async function generateScriptFromIdea(idea: string, style: string, sceneCount: number, customApiKey?: string): Promise<ScriptGenerationResult> {
  const ai = getAIClient(customApiKey);
  const fullPrompt = `
    Ý TƯỞNG CỦA NGƯỜI DÙNG:
    ---
    ${idea}
    ---
    
    PHONG CÁCH HÌNH ẢNH: ${style}

    NHIỆM VỤ CỦA BẠN:
    Bạn là một biên kịch và đạo diễn phim AI chuyên nghiệp. Hãy biến ý tưởng thô sơ trên thành một KỊCH BẢN CHI TIẾT hoàn chỉnh để sản xuất phim bằng công nghệ AI (cụ thể là Veo 3).

    YÊU CẦU CỐT LÕI (Không thể vi phạm):
    1.  **Nhất quán Nhân vật Tuyệt đối:** Xác định nhân vật và mô tả họ theo quy tắc 8 điểm (Khuôn mặt, mắt, mũi, miệng, tai, tóc, da, thần thái) + trang phục. Các chi tiết này phải giữ nguyên trong mọi cảnh.
    2.  **Cấu trúc Phân cảnh cho Veo 3:** Chia kịch bản thành CHÍNH XÁC ${sceneCount} cảnh quay, MỖI CẢNH DÀI KHOẢNG 8 GIÂY. Đây là độ dài tối ưu cho model Veo 3.
    3.  **Lời thoại Bắt buộc:** Mỗi cảnh PHẢI có lời thoại hoặc độc thoại nội tâm để nhân vật sống động.
    4.  **Chất lượng Điện ảnh:** Mỗi cảnh phải có chỉ đạo máy quay rõ ràng (Góc máy, chuyển động máy).
    5.  **Tiêu đề Cảnh:** Đặt một tiêu đề ngắn gọn cho mỗi cảnh để dễ nhận biết.

    HƯỚNG DẪN THỰC HIỆN:
    1.  **Xây dựng Nhân vật:** Tạo danh sách nhân vật với mô tả chi tiết (ADN hình ảnh & ADN giọng nói).
        *   **CỰC KỲ QUAN TRỌNG VỀ GIỌNG NÓI:** Phần mô tả giọng nói (voice_description) PHẢI BẰNG TIẾNG ANH. Nếu ý tưởng yêu cầu giọng vùng miền cụ thể (ví dụ: giọng miền Nam, giọng Sài Gòn, giọng Hà Nội), bạn PHẢI dịch sang tiếng Anh một cách rõ ràng để AI tạo video hiểu được. Ví dụ: "giọng miền Nam" -> "soft Southern Vietnamese accent from Saigon", "giọng Hà Nội" -> "Northern Vietnamese accent from Hanoi".
    2.  **Viết Kịch bản Phân cảnh:**
        *   Với mỗi cảnh (Scene), hãy viết tiêu đề, mô tả hành động, lời thoại và chỉ đạo máy quay bằng Tiếng Việt cho người dùng đọc.
        *   Đồng thời, viết một 'video_prompt_en' bằng Tiếng Anh để nạp vào AI. Prompt này phải chứa toàn bộ mô tả nhân vật (copy-paste từ bước 1), hành động, và lời thoại (để lip-sync).
        *   **CỰC KỲ QUAN TRỌNG VỀ LỜI THOẠI VÀ GIỌNG NÓI TRONG VIDEO PROMPT:** Khi nhân vật nói, bạn BẮT BUỘC phải đưa nguyên văn lời thoại và "ADN Giọng nói" (đã dịch sang tiếng Anh, đặc biệt là các giọng vùng miền như "soft Southern Vietnamese accent from Saigon") vào trong \`video_prompt_en\`.
        *   **Mẫu câu lệnh:** \`...the character says "[Nguyên văn lời thoại]" in their consistent voice ([ADN Giọng nói ở đây]), their lips moving in sync. (Important: DO NOT render text or subtitles on the video).\`

    Định dạng đầu ra là JSON theo schema đã cung cấp.
  `;

  const result = await callGeminiApi<ScriptGenerationResult>(ai, fullPrompt, scriptResponseSchema);
  if (!result.scenes) {
      throw new Error("Phản hồi JSON không hợp lệ từ API.");
  }
  return result;
}

// --- REGENERATE SINGLE SCENE (EDIT) ---
export async function regenerateScriptScene(
  currentScene: ScriptScene,
  characters: Character[],
  style: string,
  userRequest: string,
  customApiKey?: string
): Promise<ScriptScene> {
  const ai = getAIClient(customApiKey);
  
  const charactersContext = characters.map(c => `Name: ${c.name}\nDescription: ${c.description}\nVoice: ${c.voice_description}`).join('\n---\n');
  const sceneContext = JSON.stringify(currentScene, null, 2);

  const fullPrompt = `
    BỐI CẢNH (CONTEXT):
    1. Phong cách hình ảnh: "${style}"
    2. Danh sách nhân vật (BẮT BUỘC PHẢI TUÂN THỦ MÔ TẢ NÀY ĐỂ GIỮ TÍNH NHẤT QUÁN):
    ---
    ${charactersContext}
    ---
    3. Phân cảnh hiện tại (JSON):
    ${sceneContext}

    YÊU CẦU CHỈNH SỬA CỦA NGƯỜI DÙNG:
    "${userRequest}"

    NHIỆM VỤ CỦA BẠN:
    Bạn là một trợ lý đạo diễn AI. Hãy viết lại phân cảnh trên dựa theo yêu cầu của người dùng.
    
    YÊU CẦU QUAN TRỌNG:
    1. **Nhất quán:** Giữ nguyên các nhân vật (ngoại hình, giọng nói) như đã mô tả trong danh sách nhân vật.
    2. **Veo 3 Optimized:** Phân cảnh vẫn phải tuân thủ chuẩn Veo 3 (độ dài khoảng 8s, prompt tiếng Anh chi tiết).
    3. **Tiêu đề:** Cập nhật tiêu đề cảnh nếu nội dung thay đổi đáng kể.
    4. **Video Prompt En:** Cập nhật trường 'video_prompt_en' để phản ánh thay đổi. Hãy nhớ prompt này phải bao gồm mô tả chi tiết nhân vật (Visual DNA) để AI tạo video hiểu được.
    
    Hãy trả về đối tượng JSON của phân cảnh duy nhất này (ScriptScene) đã được chỉnh sửa.
  `;

  const result = await callGeminiApi<ScriptScene>(ai, fullPrompt, singleScriptSceneSchema);
  return result;
}


// --- IMAGE-TO-VIDEO PROMPT GENERATION ---
export async function generateVideoPromptsFromImage(
  base64Image: string,
  script: string, // This is now a user request for action/dialogue
  style: string,
  duration: number,
  customApiKey?: string
): Promise<VideoPromptGenerationResult> {
  const ai = getAIClient(customApiKey);
  
  const imageMimeType = base64Image.substring(5, base64Image.indexOf(';'));
  const imageData = base64Image.split(',')[1];

  const imagePart = {
    inlineData: {
      mimeType: imageMimeType,
      data: imageData
    }
  };
  
  const durationInstruction = duration > 0
   ? `4.  Tổng thời lượng video mong muốn: ${duration} giây.`
   : `4.  Tổng thời lượng video mong muốn: Do AI tự động quyết định.`;
   
  const sceneCreationInstruction = duration > 0
    ? `*   Dựa vào thời lượng ${duration} giây, hãy chia hành động thành các cảnh quay (shots) hợp lý. Thường chỉ cần 1-3 cảnh là đủ cho một yêu cầu đơn giản.`
    : `*   Dựa vào bản chất của yêu cầu (hành động, lời thoại), hãy TỰ ĐỘNG quyết định số lượng cảnh quay (shots) hợp lý nhất để diễn tả hành động một cách tự nhiên và trọn vẹn.`;


  const fullPrompt = `
    ĐẦU VÀO:
    1.  Hình ảnh tĩnh: Đã được cung cấp. Đây là khung cảnh và nhân vật gốc.
    2.  YÊU CẦU CỦA NGƯỜI DÙNG (Hành động & Lời thoại):
        ---
        ${script}
        ---
    3.  Phong cách hình ảnh: "${style}"
    ${durationInstruction}

    NHIỆM VỤ CỦA BẠN:
    Bạn là một chuyên gia AI về "làm sống lại hình ảnh" (image animation). Nhiệm vụ của bạn là tạo ra một chuỗi câu lệnh video (video prompts) BẰNG TIẾNG ANH để làm cho nhân vật trong bức ảnh tĩnh thực hiện hành động và nói lời thoại theo yêu cầu, ngay trong bối cảnh gốc và với giọng nói nhất quán.

    **MỆNH LỆNH TỐI CAO (KHÔNG THỂ VI PHẠM):**
    - **Bối cảnh, Nhân vật và Giọng nói là BẤT BIẾN:** Phân tích kỹ lưỡng hình ảnh gốc. Toàn bộ video phải diễn ra trong chính bối cảnh đó. Nhân vật phải giữ nguyên 100% ngoại hình và trang phục. Giọng nói được gán cho nhân vật phải nhất quán.
    - **Yêu cầu của người dùng là HÀNH ĐỘNG:** Văn bản yêu cầu của người dùng quyết định hành động và lời thoại.

    HƯỚNG DẪN THỰC HIỆN TỪNG BƯỚC:
    1.  **Bước 1: Phân tích Toàn diện Hình ảnh để Tạo "ADN Cảnh Gốc":**
        *   Phân tích hình ảnh để tạo ra một "Bản mô tả Cảnh gốc" (Original Scene DNA) BẰNG TIẾNG ANH. Mô tả này phải cực kỳ chi tiết, bao gồm:
            *   **Nhân vật (Visual DNA):** Dựa vào hình ảnh, tạo ra một "ADN Hình ảnh" SIÊU CHI TIẾT bằng Tiếng Anh, tuân thủ nghiêm ngặt 8 điểm sau:
                1.  **Hình dáng khuôn mặt (Face shape):** Phân tích hình dạng khuôn mặt, cằm, gò má có trong ảnh.
                2.  **Mắt (Eyes):** Mô tả hình dạng, kích thước, màu sắc, và biểu cảm của đôi mắt trong ảnh.
                3.  **Mũi (Nose):** Mô tả hình dáng mũi.
                4.  **Miệng & môi (Mouth & Lips):** Mô tả môi, hình dáng miệng, và biểu cảm hiện tại.
                5.  **Tai (Ears):** Nếu nhìn thấy, hãy mô tả.
                6.  **Tóc (Hair):** Mô tả chi tiết màu sắc, kiểu dáng, độ dài, và chất liệu tóc.
                7.  **Màu da & chi tiết nhận dạng:** Mô tả màu da và bất kỳ chi tiết nào có thể nhìn thấy như nốt ruồi, tàn nhang.
                8.  **Biểu cảm & thần thái tổng thể:** Mô tả thần thái và tính cách tổng thể của nhân vật thể hiện trong ảnh.
            *   **Giọng nói (Vocal DNA):** Dựa vào ngoại hình và biểu cảm, suy luận và gán cho nhân vật một giọng nói nhất quán BẰNG TIẾNG ANH (ví dụ: 'a gentle and warm female voice'). Giọng nói này sẽ được sử dụng cho tất cả lời thoại. Nếu yêu cầu có nhắc đến giọng vùng miền, hãy dịch sang tiếng Anh tương ứng (ví dụ: "giọng miền Nam" -> "soft Southern Vietnamese accent from Saigon").
            *   **Bối cảnh (Context):** Môi trường xung quanh, đồ vật, ánh sáng, thời gian trong ngày.
        *   "Bản mô tả Cảnh gốc" này (bao gồm cả Visual DNA, Vocal DNA và Context) là nền tảng cho mọi câu lệnh.

    2.  **Bước 2: Phân tích Yêu cầu & Lời thoại:**
        *   Đọc kỹ yêu cầu của người dùng: "${script}".
        *   Xác định hành động chính và lời thoại.
    
    3.  **Bước 3: Tạo Chuỗi Câu lệnh Video:**
        ${sceneCreationInstruction}
        *   Đối với MỖI cảnh quay, tạo MỘT câu lệnh 'video_prompt_en'.
        *   **QUY TẮC BẮT BUỘC:** Mở đầu MỖI câu lệnh bằng cách sao chép NGUYÊN VĂN "Bản mô tả Cảnh gốc" bạn đã tạo ở Bước 1.
        *   Sau đó, thêm mô tả về hành động tinh tế mà nhân vật thực hiện.
        *   **XỬ LÝ LỜI THOẠI (CỰC KỲ QUAN TRỌNG):**
            *   Nếu yêu cầu có lời thoại, bạn BẮT BUỘC phải đưa NGUYÊN VĂN lời thoại đó vào trong câu lệnh video, sử dụng giọng nói đã được định danh, để AI tạo ra chuyển động môi và âm thanh chính xác.
            *   Phải chỉ thị rõ ràng cho AI **KHÔNG ĐƯỢC HIỂN THỊ CHỮ VIẾT HOẶC PHỤ ĐỀ** trong video.
            *   **Mẫu câu lệnh:** \`...the character says "[Nguyên văn lời thoại ở đây]" in their previously described consistent voice, their lips moving in sync. (Important: DO NOT render text or subtitles on the video).\`
        *   Luôn bao gồm chi tiết máy ảnh tinh tế (ví dụ: \`subtle zoom in\`, \`static shot\`) để làm video sống động hơn.
        *   Tích hợp phong cách nghệ thuật "${style}".
        *   **Cấu trúc câu lệnh gợi ý:** \`([NGUYÊN VĂN "Bản mô tả Cảnh gốc"]), [mô tả hành động tinh tế từ yêu cầu], says "[Dialogue text]" in their consistent defined voice, their lips moving in sync (Important: DO NOT render text or subtitles on the video), [chi tiết cú máy rất nhỏ], in the style of ${style}, cinematic lighting, 8k, high detail.\`
        *   **Ví dụ (Nếu ảnh là một cô gái buồn trong quán cà phê và yêu cầu là "làm cô ấy mỉm cười và nói 'Mọi chuyện sẽ ổn thôi'"):**
            *   Prompt 1: \`(A young woman with an assigned soft, gentle voice. Visual DNA: oval face, soft features, large sad brown eyes, long brown hair, wearing a white sweater. Context: sitting alone at a small wooden table in a cozy, dimly lit cafe. A half-empty coffee cup is in front of her...), she slowly lifts her head, her melancholic expression softens into a hopeful smile, and she says "Mọi chuyện sẽ ổn thôi" in her soft and gentle voice, her lips moving in sync with the words. (Important: DO NOT render text or subtitles on the video). Extremely subtle zoom-in on her face, in the style of ${style}, cinematic, 8k.\`

    4.  **Bước 4: Định dạng Đầu ra:** Cung cấp đầu ra cuối cùng dưới dạng một đối tượng JSON hợp lệ, khớp với schema đã cho. Không thêm bất kỳ văn bản nào trước hoặc sau đối tượng JSON.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: { parts: [imagePart, { text: fullPrompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: videoResponseSchema,
        safetySettings: safetySettings,
      },
    });

    const text = response.text;
     if (!text) {
        const finishReason = response.candidates?.[0]?.finishReason;
        if (finishReason === 'SAFETY') {
             throw new Error("Nội dung bị chặn do vi phạm chính sách an toàn. Hãy thử hình ảnh khác.");
        }
        throw new Error(`Phản hồi không hợp lệ từ API. Finish Reason: ${finishReason || 'Unknown'}`);
    }
    
    const cleanedJsonText = text.trim().replace(/^```json\s*/, '').replace(/```$/, '');
    const parsedJson = JSON.parse(cleanedJsonText);
    return parsedJson as VideoPromptGenerationResult;

  } catch (error: any) {
     if (error instanceof Error && error.message.includes('JSON')) {
        throw new Error("API đã trả về một định dạng không hợp lệ. Vui lòng thử thay đổi yêu cầu hoặc hình ảnh.");
    }
    handleGeminiError(error);
  }
}

// --- TEXTBOOK IMAGE-TO-VIDEO PROMPT GENERATION ---
export async function generateVideoPromptsFromTextbook(
  base64Image: string,
  style: string,
  userRequest: string,
  customApiKey?: string
): Promise<TextbookPromptGenerationResult> {
  const ai = getAIClient(customApiKey);
  
  const imageMimeType = base64Image.substring(5, base64Image.indexOf(';'));
  const imageData = base64Image.split(',')[1];

  const imagePart = {
    inlineData: {
      mimeType: imageMimeType,
      data: imageData
    }
  };

  const fullPrompt = `
    ĐẦU VÀO CỦA BẠN:
    1. Một hình ảnh trang sách giáo khoa Tiếng Việt (đã được cung cấp), bao gồm cả hình minh họa và chữ viết.
    2. Phong cách nghệ thuật BỔ SUNG do người dùng yêu cầu: "${style}"
    3. YÊU CẦU BỔ SUNG CỦA NGƯỜI DÙNG: "${userRequest}"

    NHIỆM VỤ CỦA BẠN:
    Bạn là một đạo diễn AI và chuyên gia phân tích nghệ thuật. Nhiệm vụ của bạn là phân tích toàn diện trang sách giáo khoa để tạo ra hai thứ: 1) Một danh sách các nhân vật với mô tả chi tiết ("ADN hình ảnh" và "ADN giọng nói"). 2) Một chuỗi câu lệnh video (video prompts) BẰNG TIẾNG ANH để chuyển thể câu chuyện với tính nhất quán tuyệt đối.

    **ĐẶC BIỆT LƯU Ý VỀ YÊU CẦU BỔ SUNG:**
    Nếu người dùng có cung cấp "YÊU CẦU BỔ SUNG CỦA NGƯỜI DÙNG" ở trên, bạn phải tích hợp yêu cầu này vào kịch bản video. 
    - Nếu họ yêu cầu thêm cảnh (ví dụ: "thêm cảnh hai bạn bắt tay nhau cuối bài"), hãy sáng tạo ra các phân cảnh mới sau khi nội dung chính của bài học kết thúc, sử dụng đúng nhân vật và bối cảnh đã phân tích.
    - Nếu họ yêu cầu thay đổi cách diễn xuất, hãy điều chỉnh mô tả hành động tương ứng.

    QUY TẮC VÀ HƯỚNG DẪN CHI TIẾT:

    PHẦN 1: TẠO "ADN HÌNH ẢNH" & "ADN GIỌNG NÓI" CHO NHÂN VẬT
    1.  **Phân tích Hình minh họa:** Chỉ dựa vào hình minh họa, xác định tất cả các nhân vật chính.
    2.  **Tạo Mô tả chi tiết (ADN Hình ảnh):** Đối với mỗi nhân vật, tạo một mô tả "ADN hình ảnh" BẰNG TIẾNG ANH. Mô tả này phải cực kỳ chi tiết, chính xác 100% về ngoại hình, và phải tuân thủ nghiêm ngặt 8 điểm sau:
        1.  **Hình dáng khuôn mặt (Face shape):** Phân tích hình dạng khuôn mặt, cằm, gò má từ hình minh họa.
        2.  **Mắt (Eyes):** Mô tả hình dạng, kích thước, màu sắc, và biểu cảm của đôi mắt.
        3.  **Mũi (Nose):** Mô tả hình dáng mũi.
        4.  **Miệng & môi (Mouth & Lips):** Mô tả môi, hình dáng miệng, và biểu cảm.
        5.  **Tai (Ears):** Nếu nhìn thấy, hãy mô tả.
        6.  **Tóc (Hair):** Mô tả chi tiết màu sắc, kiểu dáng, độ dài, và chất liệu tóc.
        7.  **Màu da & chi tiết nhận dạng:** Mô tả màu da và bất kỳ chi tiết nào như má hồng, tàn nhang.
        8.  **Biểu cảm & thần thái tổng thể:** Mô tả thần thái và tính cách tổng thể của nhân vật.
    3.  **Tạo Mô tả Giọng nói (ADN Giọng nói):** Dựa trên hình minh họa và bối cảnh câu chuyện, hãy gán cho mỗi nhân vật một mô tả giọng nói nhất quán BẰNG TIẾNG ANH (ví dụ: "a cheerful young boy's voice", "a calm and gentle mother's voice"). Nếu có yêu cầu giọng vùng miền, hãy dịch chuẩn xác (ví dụ: "giọng miền Nam" -> "soft Southern Vietnamese accent from Saigon"). Đây là "ADN" giọng nói của họ và phải được sử dụng xuyên suốt.

    PHẦN 2: TẠO CÂU LỆNH VIDEO CHO CÁC PHÂN CẢNH
    1.  **Phân tích Toàn diện (Hình ảnh + Chữ viết):**
        *   Sự kết hợp giữa hình minh họa và văn bản là nguồn chân lý.
        *   **HÌNH MINH HỌA LÀ TỐI THƯỢNG VỀ HÌNH ẢNH:** Quyết định ngoại hình nhân vật, bối cảnh, và PHONG CÁCH NGHỆ THUẬT gốc.
        *   **VĂN BẢN TIẾNG VIỆT LÀ TỐI THƯỢNG VỀ CỐT TRUYỆN:** Quyết định hành động và LỜI THOẠI.

    2.  **Xử lý Lời thoại (CỰC KỲ QUAN TRỌNG):**
        *   Đọc kỹ phần văn bản Tiếng Việt để xác định tất cả các đoạn hội thoại hiện có.
        *   **TẠO LỜI THOẠI SÁNG TẠO (QUAN TRỌNG): Nếu văn bản gốc chỉ là lời kể và không có lời thoại trực tiếp (ví dụ, không có dấu ngoặc kép hay gạch đầu dòng), bạn phải SÁNG TẠO ra các đoạn hội thoại tự nhiên, hợp lý cho các nhân vật để làm câu chuyện sống động hơn. Lời thoại này phải phù hợp với bối cảnh và tính cách nhân vật đã được phân tích. Sau đó, tích hợp lời thoại mới tạo này vào câu lệnh video theo đúng quy tắc.**
        *   Khi một nhân vật nói (dù là lời thoại gốc hay lời thoại mới tạo), câu lệnh video BẮT BUỘC phải đưa NGUYÊN VĂN lời thoại Tiếng Việt đó vào VÀ phải sử dụng "ADN Giọng nói" đã định nghĩa ở PHẦN 1.
        *   Phải chỉ thị rõ ràng cho AI **KHÔNG ĐƯỢC HIỂN THỊ CHỮ VIẾT HOẶC PHỤ ĐỀ** trong video.
        *   **Mẫu câu lệnh:** \`...the character says "[Nguyên văn lời thoại Tiếng Việt ở đây]" in their consistent voice ([Nguyên văn "ADN Giọng nói"]), their lips moving in sync. (Important: DO NOT render text or subtitles on the video).\`

    3.  **Tự động Quyết định Số lượng Phân cảnh:** Dựa vào câu chuyện VÀ yêu cầu bổ sung của người dùng, tự quyết định số lượng phân cảnh (video shots) cần thiết, mỗi cảnh dài khoảng 8 giây.

    4.  **Tạo Câu lệnh Video chi tiết (Bằng Tiếng Anh):**
        *   Đối với mỗi phân cảnh, tạo MỘT câu lệnh 'video_prompt_en'.
        *   **Nhất quán Nhân vật và Giọng nói:** Mở đầu MỖI câu lệnh bằng cách sao chép NGUYÊN VĂN "ADN hình ảnh" của nhân vật (đã được tạo theo 8 điểm ở trên). Khi nhân vật nói, hãy sử dụng "ADN Giọng nói" của họ.
        *   **Tích hợp Phong cách từ Ảnh gốc:** MỖI câu lệnh video PHẢI bao gồm mô tả phong cách nghệ thuật của hình minh họa gốc, có thể bổ sung thêm các từ khóa từ phong cách "${style}".
        *   **Mô tả Hành động & Chuyển động:** Mô tả rõ ràng hành động và luôn bao gồm chi tiết máy ảnh.
        *   **Cấu trúc câu lệnh gợi ý:** \`([Toàn bộ "ADN hình ảnh" 8 điểm của nhân vật]), [mô tả hành động và chuyển động], [chi tiết bối cảnh], says "[Nguyên văn lời thoại Tiếng Việt]" in their consistent voice ([Nguyên văn "ADN Giọng nói"]), their lips moving in sync (Important: DO NOT render text or subtitles on the video), [cú máy, góc máy, và chuyển động máy], in the art style of the original illustration, with enhancements like ${style}, 8k, high detail.\`

    5.  **Định dạng Đầu ra:** Cung cấp đầu ra cuối cùng dưới dạng một đối tượng JSON hợp lệ, khớp với schema đã cho (bao gồm cả 'characters' và 'scenes'). Không thêm bất kỳ văn bản nào trước hoặc sau đối tượng JSON.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: { parts: [imagePart, { text: fullPrompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: textbookResponseSchema,
        safetySettings: safetySettings,
      },
    });

    const text = response.text;
     if (!text) {
        const finishReason = response.candidates?.[0]?.finishReason;
        if (finishReason === 'SAFETY') {
             throw new Error("Nội dung bị chặn do vi phạm chính sách an toàn. Hãy thử hình ảnh khác.");
        }
        throw new Error(`Phản hồi không hợp lệ từ API. Finish Reason: ${finishReason || 'Unknown'}`);
    }
    
    const cleanedJsonText = text.trim().replace(/^```json\s*/, '').replace(/```$/, '');
    const parsedJson = JSON.parse(cleanedJsonText);
    return parsedJson as TextbookPromptGenerationResult;

  } catch (error: any) {
     if (error instanceof Error && error.message.includes('JSON')) {
        throw new Error("API đã trả về một định dạng không hợp lệ. Vui lòng thử thay đổi hình ảnh.");
    }
    handleGeminiError(error);
  }
}

// --- IMAGE-TO-SCRIPT GENERATION ---
export async function generateScriptFromImage(
  base64Image: string,
  idea: string,
  style: string,
  sceneCount: number,
  customApiKey?: string
): Promise<ScriptGenerationResult> {
  const ai = getAIClient(customApiKey);
  const imageMimeType = base64Image.substring(5, base64Image.indexOf(';'));
  const imageData = base64Image.split(',')[1];

  const imagePart = {
    inlineData: {
      mimeType: imageMimeType,
      data: imageData
    }
  };

  const fullPrompt = `
    ĐẦU VÀO:
    1. Hình ảnh tĩnh: Đã được cung cấp. Đây là bối cảnh và nhân vật gốc.
    2. Ý TƯỞNG BỔ SUNG CỦA NGƯỜI DÙNG (Tùy chọn):
    ---
    ${idea}
    ---
    3. PHONG CÁCH HÌNH ẢNH: ${style}

    NHIỆM VỤ CỦA BẠN:
    Bạn là một biên kịch và đạo diễn phim AI chuyên nghiệp. Hãy phân tích hình ảnh được cung cấp và kết hợp với ý tưởng bổ sung (nếu có) để tạo ra một KỊCH BẢN CHI TIẾT hoàn chỉnh để sản xuất phim bằng công nghệ AI (cụ thể là Veo 3).

    YÊU CẦU CỐT LÕI (Không thể vi phạm):
    1.  **Nhất quán Nhân vật Tuyệt đối:** Xác định nhân vật từ hình ảnh và mô tả họ theo quy tắc 8 điểm (Khuôn mặt, mắt, mũi, miệng, tai, tóc, da, thần thái) + trang phục. Các chi tiết này phải giữ nguyên trong mọi cảnh.
    2.  **Cấu trúc Phân cảnh cho Veo 3:** Chia kịch bản thành CHÍNH XÁC ${sceneCount} cảnh quay, MỖI CẢNH DÀI KHOẢNG 8 GIÂY. Đây là độ dài tối ưu cho model Veo 3.
    3.  **Lời thoại Bắt buộc:** Mỗi cảnh PHẢI có lời thoại hoặc độc thoại nội tâm để nhân vật sống động.
    4.  **Chất lượng Điện ảnh:** Mỗi cảnh phải có chỉ đạo máy quay rõ ràng (Góc máy, chuyển động máy).
    5.  **Tiêu đề Cảnh:** Đặt một tiêu đề ngắn gọn cho mỗi cảnh để dễ nhận biết.

    HƯỚNG DẪN THỰC HIỆN:
    1.  **Xây dựng Nhân vật:** Tạo danh sách nhân vật với mô tả chi tiết (ADN hình ảnh & ADN giọng nói) dựa trên hình ảnh.
        *   **CỰC KỲ QUAN TRỌNG VỀ GIỌNG NÓI:** Phần mô tả giọng nói (voice_description) PHẢI BẰNG TIẾNG ANH. Nếu ý tưởng yêu cầu giọng vùng miền cụ thể, bạn PHẢI dịch sang tiếng Anh một cách rõ ràng để AI tạo video hiểu được.
    2.  **Viết Kịch bản Phân cảnh:**
        *   Với mỗi cảnh (Scene), hãy viết tiêu đề, mô tả hành động, lời thoại và chỉ đạo máy quay bằng Tiếng Việt cho người dùng đọc.
        *   Đồng thời, viết một 'video_prompt_en' bằng Tiếng Anh để nạp vào AI. Prompt này phải chứa toàn bộ mô tả nhân vật (copy-paste từ bước 1), hành động, và lời thoại (để lip-sync).
        *   **CỰC KỲ QUAN TRỌNG VỀ LỜI THOẠI VÀ GIỌNG NÓI TRONG VIDEO PROMPT:** Khi nhân vật nói, bạn BẮT BUỘC phải đưa nguyên văn lời thoại và "ADN Giọng nói" vào trong \`video_prompt_en\`.
        *   **Mẫu câu lệnh:** \`...the character says "[Nguyên văn lời thoại]" in their consistent voice ([ADN Giọng nói ở đây]), their lips moving in sync. (Important: DO NOT render text or subtitles on the video).\`

    Định dạng đầu ra là JSON theo schema đã cung cấp.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: { parts: [imagePart, { text: fullPrompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: scriptResponseSchema,
        safetySettings: safetySettings,
      },
    });

    const text = response.text;
     if (!text) {
        const finishReason = response.candidates?.[0]?.finishReason;
        if (finishReason === 'SAFETY') {
             throw new Error("Nội dung bị chặn do vi phạm chính sách an toàn. Hãy thử hình ảnh khác.");
        }
        throw new Error(`Phản hồi không hợp lệ từ API. Finish Reason: ${finishReason || 'Unknown'}`);
    }
    
    const cleanedJsonText = text.trim().replace(/^```json\s*/, '').replace(/```$/, '');
    const parsedJson = JSON.parse(cleanedJsonText);
    return parsedJson as ScriptGenerationResult;

  } catch (error: any) {
     if (error instanceof Error && error.message.includes('JSON')) {
        throw new Error("API đã trả về một định dạng không hợp lệ. Vui lòng thử thay đổi hình ảnh.");
    }
    handleGeminiError(error);
  }
}