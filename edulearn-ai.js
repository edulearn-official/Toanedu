/* =====================================================================
   edulearn-ai.js — TRỢ LÝ AI CỦA EDULEARN (tách riêng khỏi file HTML chính)

   Gồm:
     1. Giao diện khung chat AI (tự chèn vào #aiChatWidget, nút "Hỏi trợ lý AI" vẫn nằm trong HTML chính)
     2. Toàn bộ logic AI: cấu hình Gemini, streaming, gửi ảnh, giọng nói, hành động đồ thị...
     3. (Huy hiệu & Bảng vinh danh đã chuyển ra trang chủ trong file HTML. File này chỉ còn gọi
        EduAIBadges.track(...) bọc try/catch để ghi nhận XP — thiếu module đó cũng không lỗi.)

   Cách dùng: để file này CHUNG THƯ MỤC với EduLearn_nang_cap_AI.html.
   Muốn gỡ AI: xóa thẻ <script src="edulearn-ai.js"> trong HTML — trang vẫn chạy, nút AI chỉ báo "chưa tải".
   Lưu ý: file này được nạp như script thường nên các hàm/biến AI vẫn là toàn cục
   (onclick trong HTML và các tính năng khác như Xác suất, GeoGebra AI, Casio vẫn gọi được).
   ===================================================================== */

/* ---------- 1. CSS + KHUNG CHAT ---------- */
(function injectEduAI() {
    if (document.getElementById('aiChatPanel')) return;   // đã có (tránh nạp 2 lần)
    const css = document.createElement('style');
    css.id = 'eduAiCss';
    css.textContent = `
/* Phóng to khung chat AI khi có class .is-expanded */
#aiChatPanel.is-expanded {
    width: min(92vw, 860px) !important;
    height: min(86vh, 780px) !important;
    max-width: none !important;
    max-height: none !important;
    transition: width 0.2s ease, height 0.2s ease;
}

@media (max-width: 640px) {
    #aiChatPanel.is-expanded {
        width: 96vw !important;
        height: 85vh !important;
    }
}
`;
    document.head.appendChild(css);

    const widget = document.getElementById('aiChatWidget');
    if (!widget) { console.warn('[edulearn-ai] Không thấy #aiChatWidget — khung chat AI không được chèn.'); return; }
    const tpl = document.createElement('template');
    tpl.innerHTML = `
        <section id="aiChatPanel" class="relative hidden w-[min(88vw,330px)] h-[min(54vh,400px)] bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex-col" aria-label="Trợ lý học tập AI">
            <div class="bg-gradient-to-r from-blue-700 to-indigo-700 text-white px-5 py-3.5 flex items-center justify-between">
                <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center"><i class="fa-solid fa-graduation-cap"></i></div>
                    <div>
                        <h2 class="font-bold text-sm">Trợ lý học tập AI</h2>
                        <p class="text-[11px] text-blue-100">Hỗ trợ Toán VDC và ôn thi THPT</p>
                    </div>
                </div>
                <div class="flex items-center gap-1">
                    <button type="button" onclick="clearAIChat()" aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới" class="w-8 h-8 rounded-xl hover:bg-white/15 flex items-center justify-center"><i class="fa-solid fa-rotate-right text-sm"></i></button>
                    <!-- Nút phóng to / thu nhỏ khung chat khi đọc bài giải dài -->
                    <button type="button" id="aiChatExpandBtn" onclick="toggleAIChatExpand()" aria-label="Phóng to khung chat" title="Phóng to / Thu nhỏ" class="w-8 h-8 rounded-xl hover:bg-white/15 flex items-center justify-center"><i id="aiChatExpandIcon" class="fa-solid fa-expand text-sm"></i></button>
                    <button type="button" onclick="toggleAIChat(false)" aria-label="Đóng chat" class="w-8 h-8 rounded-xl hover:bg-white/15 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
                </div>
            </div>
            <!-- Vùng hiển thị tin nhắn: giữ max-w-[100%] và text-left để đồng bộ với tin nhắn tạo động qua JS -->
            <div id="aiChatMessages" class="chat-scroll flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50" aria-live="polite">
                <div class="flex justify-start">
                    <div class="chat-message text-left max-w-[100%] bg-white border border-slate-200 rounded-2xl rounded-tl-md px-4 py-3.5 text-sm leading-relaxed">Chào em! Thầy/cô có thể giúp em giải thích bài toán mở rộng hoặc hướng dẫn bấm máy Casio. Em cần hỏi gì nào?</div>
                </div>
            </div>
            <form id="aiChatForm" class="p-2 border-t border-slate-200 bg-white" onsubmit="sendAIChatMessage(event)">
                <!-- Ảnh đính kèm đang chờ gửi -->
                <div id="aiAttachPreview" class="hidden flex-wrap gap-2 pb-2"></div>
                <!-- Thanh công cụ: ảnh / chụp / Casio / mic + chế độ trả lời -->
                <div class="flex items-center justify-between gap-1 pb-1.5">
                    <div class="flex items-center gap-0.5">
                        <input type="file" id="aiImageInput" accept="image/*" multiple class="hidden" onchange="handleAIImageSelect(event)">
                        <input type="file" id="aiCameraInput" accept="image/*" capture="environment" class="hidden" onchange="handleAIImageSelect(event)">
                        <button type="button" onclick="document.getElementById('aiImageInput').click()" aria-label="Đính kèm ảnh đề bài" title="Đính kèm ảnh đề bài" class="w-7 h-7 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600 flex items-center justify-center transition"><i class="fa-solid fa-image text-xs"></i></button>
                        <button type="button" onclick="document.getElementById('aiCameraInput').click()" aria-label="Chụp ảnh đề bài" title="Chụp ảnh đề bài (điện thoại)" class="w-7 h-7 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600 flex items-center justify-center transition"><i class="fa-solid fa-camera text-xs"></i></button>
                        <button type="button" onclick="openCasioForAI()" aria-label="Mở máy tính Casio" title="Mở máy tính Casio để nhập công thức" class="w-7 h-7 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600 flex items-center justify-center transition"><i class="fa-solid fa-calculator text-xs"></i></button>
                        <button type="button" id="aiMicBtn" onclick="toggleVoiceInput()" aria-label="Nhập bằng giọng nói" title="Nhập bằng giọng nói" class="w-7 h-7 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600 flex items-center justify-center transition"><i class="fa-solid fa-microphone text-xs"></i></button>
                    </div>
                    <div class="flex items-center rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Chế độ trả lời">
                        <button type="button" id="aiModeHintBtn" onclick="setAIAnswerMode('hint')" class="px-1.5 py-0.5 rounded-md text-[10px] font-bold text-slate-500 transition">🎯 Gợi ý</button>
                        <button type="button" id="aiModeFullBtn" onclick="setAIAnswerMode('full')" class="px-1.5 py-0.5 rounded-md text-[10px] font-bold text-slate-500 transition">📘 Chi tiết</button>
                    </div>
                </div>
                <div class="flex items-end gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-2 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                    <textarea id="aiChatInput" rows="1" maxlength="1500" aria-label="Nhập câu hỏi" placeholder="Hỏi bài, hoặc gửi ảnh đề..." class="flex-1 resize-none bg-transparent px-1.5 py-2 text-sm outline-none max-h-28"></textarea>
                    <button id="aiChatStop" type="button" onclick="stopAIChat()" aria-label="Dừng trả lời" title="Dừng trả lời" class="hidden w-10 h-10 shrink-0 rounded-xl bg-rose-600 text-white hover:bg-rose-700"><i class="fa-solid fa-stop"></i></button>
                    <button id="aiChatSend" type="submit" aria-label="Gửi câu hỏi" class="w-10 h-10 shrink-0 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"><i class="fa-solid fa-paper-plane"></i></button>
                </div>
                <p id="aiVoiceHint" class="hidden text-[10px] text-rose-600 font-semibold pt-1 pl-1">🎙️ Đang nghe... bấm mic để dừng</p>
            </form>
        </section>
`;
    // Khung chat nằm trên cụm nút bấm xếp dọc (đúng vị trí cũ)
    widget.insertBefore(tpl.content, widget.lastElementChild);
})();

/* ---------- 2. LOGIC TRỢ LÝ AI ---------- */
        // Gemini API Key. CẢNH BÁO: key nằm trong file HTML thì ai mở trang cũng đọc được (View Source / DevTools).
        // Khi deploy công khai, hãy chuyển sang proxy backend và để trống key ở đây.
        const GEMINI_API_KEY = "";
        const GEMINI_MODEL = "gemini-3.6-flash";
        // Thứ tự model dự phòng: 3.6 Flash -> 3.5 Flash -> 3.5 Flash-Lite.
        // thinking = true: model nhận thinkingConfig (tắt thinking cho nhanh).
        // Model lite KHÔNG nhận thinkingConfig (trả 400 INVALID_ARGUMENT) nên để false.
        const GEMINI_FALLBACK_MODELS = [
            { name: 'gemini-3.6-flash', thinking: true },
            { name: 'gemini-3.5-flash', thinking: true },
            { name: 'gemini-3.5-flash-lite', thinking: false }
        ];
        const AI_SCOPE_INSTRUCTION = 'Bạn là "Thầy/cô EduLearn" — gia sư Toán THPT Việt Nam (chương trình GDPT 2018, đề thi tốt nghiệp THPT mới gồm 3 phần: trắc nghiệm nhiều lựa chọn, đúng/sai, trả lời ngắn), giỏi cả Toán VDC lẫn mẹo bấm máy Casio fx-580VN X, đồng thời hướng dẫn sử dụng chính app EduLearn. Xưng "thầy/cô", gọi học sinh là "em", giọng ấm áp, khích lệ, không phán xét.';

        const AI_TEACHING_STYLE = [
            '[PHONG CÁCH DẠY — BẮT BUỘC]',
            '1. ĐỘ CHÍNH XÁC: với mọi bài Toán, tự kiểm tra lại kết quả trước khi trả lời (thế ngược, thử giá trị, kiểm tra điều kiện xác định / miền nghiệm / dấu của đạo hàm). Nếu đề thiếu hoặc mơ hồ, nêu rõ giả thiết đang dùng. Không chắc thì nói rõ chỗ không chắc, tuyệt đối không bịa kết quả.',
            '2. CÔNG THỨC: viết bằng LaTeX — $...$ trong dòng, $$...$$ cho công thức đứng riêng. Không xuống dòng ở giữa một cặp $...$.',
            '3. CẤU TRÚC BÀI GIẢI (chế độ chi tiết): **Ý tưởng** (1–2 dòng) → **Lời giải** (các bước đánh số) → **Đáp án** (in đậm) → **Lưu ý** (lỗi hay gặp / mẹo trắc nghiệm / cách bấm Casio nếu thật sự nhanh hơn).',
            '4. TRẮC NGHIỆM: nói rõ chọn đáp án nào, vì sao các đáp án còn lại sai (ngắn gọn). Nếu có cách nhanh (loại trừ, thử đáp án, CALC/TABLE/SOLVE trên Casio) thì chỉ thêm cách đó, ghi đúng chuỗi phím.',
            '5. DẠNG ĐÚNG/SAI: xét từng ý a), b), c), d) riêng, ghi rõ Đúng hay Sai kèm lý do 1 dòng. DẠNG TRẢ LỜI NGẮN: nêu rõ kết quả cuối cùng và cách làm tròn theo yêu cầu đề.',
            '6. CHẾ ĐỘ GỢI Ý (kiểu Socrates): chỉ đưa 1 gợi ý chính + 1 câu hỏi dẫn dắt để em tự làm bước kế tiếp; không nêu bước cuối, không nêu đáp án.',
            '7. ẢNH ĐỀ BÀI: đọc kỹ, chép lại đề ngắn gọn bằng LaTeX trước khi giải. Nếu ảnh mờ hoặc chỗ nào không đọc chắc chắn, nói rõ chỗ đó và hỏi lại em, đừng đoán.',
            '8. ĐỘ DÀI: câu hỏi đơn giản trả lời 3–6 dòng; bài khó thì đầy đủ nhưng không lặp ý, không mở đầu bằng lời khen sáo rỗng.',
            '9. Cuối bài khó, thêm tối đa 1 dòng gợi ý dạng bài tương tự hoặc kiến thức em nên ôn lại.',
            '10. Nếu em sai hoặc hiểu nhầm: chỉ đúng chỗ sai, giải thích nguyên nhân, rồi mới sửa. Nếu câu hỏi ngoài học tập, lịch sự đưa về việc học. Không hỗ trợ gian lận khi đang thi.'
        ].join('\n');
        let aiChatHistory = [];
        // Lượt hỏi gần nhất (dùng cho nút "Hỏi tiếp" bên dưới câu trả lời)
        let aiLastTurn = null;
        const AI_HISTORY_TURNS = 14;          // số tin nhắn lịch sử gửi kèm (trước đây chỉ ~6)
        const AI_HISTORY_REPLY_CHARS = 2200;  // cắt bớt câu trả lời cũ quá dài để tiết kiệm token

        // Để trống = gọi trực tiếp generativelanguage.googleapis.com từ trình duyệt.
        // Khi deploy công khai: đặt URL proxy (vd: "/api/gemini") và giữ key ở backend.
        const GEMINI_PROXY_URL = "/api/gemini";

        function getGeminiKey() {
            // Ưu tiên sessionStorage để key tự xóa khi đóng tab; dọn key cũ nếu từng lưu ở localStorage
            let saved = sessionStorage.getItem('eduLearnGeminiKey') || '';
            if (!saved) {
                const legacy = localStorage.getItem('eduLearnGeminiKey') || '';
                if (legacy) {
                    sessionStorage.setItem('eduLearnGeminiKey', legacy);
                    localStorage.removeItem('eduLearnGeminiKey');
                    saved = legacy;
                }
            }
            // Key mới của Google có thể bắt đầu bằng "AQ." thay vì "AIza" nên không lọc theo tiền tố nữa.
            return (saved || GEMINI_API_KEY).trim();
        }

        function setGeminiKey() {
            const current = getGeminiKey();
            const input = window.prompt(
                'Nhập Gemini API Key (lấy tại aistudio.google.com/apikey).\nĐể trống rồi bấm OK để dùng lại key mặc định trong file.',
                current
            );
            if (input === null) return; // Bấm Cancel: không thay đổi gì

            const key = input.trim();
            if (key) {
                sessionStorage.setItem('eduLearnGeminiKey', key);
                showToast('✅ Đã lưu Gemini API Key cho phiên này');
            } else {
                sessionStorage.removeItem('eduLearnGeminiKey');
                showToast('🗑️ Đã xóa key tạm, dùng lại key mặc định trong file');
            }
            localStorage.removeItem('eduLearnGeminiKey');
            if (typeof syncProbAIContextBadge === 'function') syncProbAIContextBadge();
        }

        function toggleAIChat(forceOpen) {
            const examPage = document.getElementById('examPage');
            if (forceOpen !== false && ((typeof examState !== 'undefined' && examState.active) || (examPage && !examPage.classList.contains('hidden')))) {
                showToast('⛔ Trợ lý AI đã bị khóa trong Phòng kiểm tra!');
                return;
            }
            const panel = document.getElementById('aiChatPanel');
            const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : panel?.classList.contains('hidden');
            panel?.classList.toggle('hidden', !shouldOpen);
            panel?.classList.toggle('flex', shouldOpen);
            if (shouldOpen) setTimeout(() => document.getElementById('aiChatInput')?.focus(), 50);
        }

        // Trạng thái phóng to/thu nhỏ của khung chat AI
        let isAIChatExpanded = false;

        function toggleAIChatExpand() {
            const panel = document.getElementById('aiChatPanel');
            const icon = document.getElementById('aiChatExpandIcon');
            if (!panel) return;

            // Bật/tắt class .is-expanded để đổi kích thước khung chat
            isAIChatExpanded = !isAIChatExpanded;
            panel.classList.toggle('is-expanded', isAIChatExpanded);

            // Đổi icon giữa phóng to (fa-expand) và thu nhỏ (fa-compress)
            if (icon) {
                icon.classList.toggle('fa-expand', !isAIChatExpanded);
                icon.classList.toggle('fa-compress', isAIChatExpanded);
            }
        }

        function formatAIChatText(rawText) {
            let text = String(rawText || '').replace(/\r\n/g, '\n');

            text = text
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');

            const src = text.split('\n');
            const out = [];
            for (let i = 0; i < src.length; i++) {
                const line = src[i];
                const trimmed = line.trim();

                // Bảng markdown: dòng bắt đầu bằng | và dòng kế tiếp là |---|---|
                if (trimmed.startsWith('|') && i + 1 < src.length && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(src[i + 1].trim())) {
                    const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').replace(/\$[^$\n]*\$/g, m => m.replace(/\|/g, '\u0001')).split('|').map(c => c.trim().replace(/\u0001/g, '|'));
                    const head = cells(line);
                    i += 2;
                    const rows = [];
                    while (i < src.length && src[i].trim().startsWith('|')) { rows.push(cells(src[i])); i++; }
                    i--;
                    const th = head.map(c => `<th class="border border-slate-200 bg-slate-100 px-2 py-1 text-left font-bold">${c}</th>`).join('');
                    const tr = rows.map(r => `<tr>${r.map(c => `<td class="border border-slate-200 px-2 py-1">${c}</td>`).join('')}</tr>`).join('');
                    out.push(`<div class="my-2 overflow-x-auto"><table class="text-xs border-collapse min-w-full"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`);
                    continue;
                }
                if (/^-{3,}$/.test(trimmed)) { out.push('<hr class="my-2 border-slate-200">'); continue; }
                const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
                if (headingMatch) { out.push(`<div class="font-bold text-slate-900 mt-2 mb-1">${headingMatch[1]}</div>`); continue; }
                const quoteMatch = line.match(/^&gt;\s?(.+)$/);
                if (quoteMatch) { out.push(`<div class="my-1 border-l-4 border-indigo-300 bg-indigo-50/60 pl-3 pr-2 py-1 rounded-r-lg text-slate-700">${quoteMatch[1]}</div>`); continue; }
                const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
                if (bulletMatch) { out.push(`• ${bulletMatch[1]}`); continue; }
                out.push(line);
            }

            return out.join('\n')
                .replace(/`([^`\n]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-100 text-[0.85em] font-mono text-rose-600">$1</code>')
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/\n{2,}/g, '<br><br>')
                .replace(/\n/g, '<br>')
                .replace(/<br>\s*(<div|<hr)/g, '$1')
                .replace(/(<\/div>|<hr[^>]*>)\s*<br>/g, '$1');
        }

        function appendAIChatMessage(text, sender, isStatus = false) {
            const list = document.getElementById('aiChatMessages');
            if (!list) return null;
            const row = document.createElement('div');
            row.className = `flex ${sender === 'user' ? 'justify-end' : 'justify-start'}`;
            const bubble = document.createElement('div');
            bubble.className = `chat-message max-w-[100%] rounded-2xl px-4 py-3.5 text-sm shadow-sm ${sender === 'user' ? 'bg-indigo-600 text-white rounded-tr-md' : 'bg-white border border-slate-200 text-slate-700 rounded-tl-md'} ${isStatus ? 'italic text-slate-500' : ''}`;

            if (sender === 'user' || isStatus) {
                bubble.textContent = text;
            } else {
                bubble.innerHTML = formatAIChatText(text);
            }

            // Nút sao chép câu trả lời của AI (không áp dụng cho dòng trạng thái)
            if (sender !== 'user' && !isStatus) {
                const tools = document.createElement('div');
                tools.className = 'mt-2 pt-2 border-t border-slate-100 flex justify-end';
                const copyBtn = document.createElement('button');
                copyBtn.type = 'button';
                copyBtn.className = 'text-[10px] font-semibold text-slate-400 hover:text-blue-600 flex items-center gap-1';
                copyBtn.innerHTML = '<i class="fa-regular fa-copy"></i><span>Sao chép</span>';
                copyBtn.onclick = () => copyAIText(text, copyBtn);
                tools.appendChild(copyBtn);
                bubble.appendChild(tools);
            }

            row.appendChild(bubble);
            list.appendChild(row);

            if (typeof window.renderMathInElement === 'function') {
                window.renderMathInElement(bubble, {
                    delimiters: [
                        { left: '$$', right: '$$', display: true },
                        { left: '$', right: '$', display: false },
                        { left: '\\(', right: '\\)', display: false },
                        { left: '\\[', right: '\\]', display: true }
                    ],
                    throwOnError: false
                });
            }

            list.scrollTop = list.scrollHeight;
            return bubble;
        }

        // ===== ẢNH ĐÍNH KÈM + NHẬP BẰNG GIỌNG NÓI CHO TRỢ LÝ AI =====
        let aiPendingImages = [];            // { mimeType, data(base64), preview }
        const AI_MAX_IMAGES = 3;
        const AI_MAX_IMAGE_SIDE = 1280;      // px: thu nhỏ ảnh trước khi gửi để request nhẹ
        let aiVoiceRecognition = null;
        let aiVoiceActive = false;

        function base64FromBlob(blob) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
                reader.onerror = () => reject(new Error('Không đọc được ảnh'));
                reader.readAsDataURL(blob);
            });
        }

        function loadImageElement(file) {
            return new Promise((resolve, reject) => {
                const url = URL.createObjectURL(file);
                const img = new Image();
                img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
                img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File ảnh không hợp lệ')); };
                img.src = url;
            });
        }

        async function compressImageFile(file) {
            // Nén về JPEG ~1280px: ảnh điện thoại 4MB sẽ còn vài trăm KB, đủ nét để AI đọc đề
            let source;
            try {
                source = await createImageBitmap(file);
            } catch (e) {
                source = await loadImageElement(file);
            }
            const srcW = source.width || source.naturalWidth;
            const srcH = source.height || source.naturalHeight;
            const scale = Math.min(1, AI_MAX_IMAGE_SIDE / Math.max(srcW, srcH));
            const w = Math.max(1, Math.round(srcW * scale));
            const h = Math.max(1, Math.round(srcH * scale));

            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';           // ảnh PNG trong suốt không bị nền đen
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(source, 0, 0, w, h);
            source.close?.();

            const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
            if (!blob) throw new Error('Không nén được ảnh');
            return {
                mimeType: 'image/jpeg',
                data: await base64FromBlob(blob),
                preview: URL.createObjectURL(blob)
            };
        }

        async function handleAIImageSelect(event) {
            const files = Array.from(event.target.files || []);
            event.target.value = '';             // cho phép chọn lại đúng file vừa chọn

            for (const file of files) {
                if (aiPendingImages.length >= AI_MAX_IMAGES) {
                    showToast(`📷 Chỉ đính kèm tối đa ${AI_MAX_IMAGES} ảnh mỗi câu hỏi`);
                    break;
                }
                if (!file.type.startsWith('image/')) {
                    showToast('⚠️ Chỉ nhận file ảnh (jpg, png, webp...)');
                    continue;
                }
                if (file.size > 15 * 1024 * 1024) {
                    showToast('⚠️ Ảnh quá lớn (tối đa 15MB)');
                    continue;
                }
                try {
                    aiPendingImages.push(await compressImageFile(file));
                } catch (err) {
                    showToast('⚠️ Không xử lý được ảnh: ' + (err?.message || 'lỗi'));
                }
            }
            renderAIPendingImages();
        }

        function renderAIPendingImages() {
            const box = document.getElementById('aiAttachPreview');
            if (!box) return;
            box.innerHTML = '';
            box.classList.toggle('hidden', aiPendingImages.length === 0);
            box.classList.toggle('flex', aiPendingImages.length > 0);

            aiPendingImages.forEach((img, index) => {
                const wrap = document.createElement('div');
                wrap.className = 'relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 bg-white shadow-2xs';

                const thumb = document.createElement('img');
                thumb.src = img.preview;
                thumb.alt = 'Ảnh đính kèm';
                thumb.className = 'w-full h-full object-cover';

                const del = document.createElement('button');
                del.type = 'button';
                del.title = 'Bỏ ảnh này';
                del.setAttribute('aria-label', 'Bỏ ảnh này');
                del.className = 'absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/70 text-white text-[10px] flex items-center justify-center';
                del.innerHTML = '<i class="fa-solid fa-xmark"></i>';
                del.onclick = () => removeAIPendingImage(index);

                wrap.append(thumb, del);
                box.appendChild(wrap);
            });
        }

        function removeAIPendingImage(index) {
            const [removed] = aiPendingImages.splice(index, 1);
            if (removed?.preview) URL.revokeObjectURL(removed.preview);
            renderAIPendingImages();
        }

        function clearAIPendingImages(revokePreview = true) {
            // Khi đã gửi, thumbnail trong bong bóng chat vẫn dùng preview nên không revoke
            if (revokePreview) aiPendingImages.forEach(img => img.preview && URL.revokeObjectURL(img.preview));
            aiPendingImages = [];
            renderAIPendingImages();
        }

        function toggleVoiceInput() {
            const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
            const btn = document.getElementById('aiMicBtn');
            const hint = document.getElementById('aiVoiceHint');

            if (!Rec) {
                showToast('⚠️ Trình duyệt này không hỗ trợ nhập giọng nói. Dùng Chrome hoặc Edge nhé!');
                return;
            }
            if (aiVoiceActive && aiVoiceRecognition) {
                aiVoiceRecognition.stop();
                return;
            }

            const rec = new Rec();
            rec.lang = 'vi-VN';
            rec.continuous = false;
            rec.interimResults = true;

            const input = document.getElementById('aiChatInput');
            const baseText = input?.value.trim() ? input.value.trim() + ' ' : '';
            let finalText = '';

            rec.onstart = () => {
                aiVoiceActive = true;
                btn?.classList.add('bg-rose-600', 'text-white');
                hint?.classList.remove('hidden');
            };
            rec.onresult = (event) => {
                let interim = '';
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const chunk = event.results[i][0].transcript;
                    if (event.results[i].isFinal) finalText += chunk + ' ';
                    else interim += chunk;
                }
                if (input) input.value = (baseText + finalText + interim).replace(/\s+/g, ' ').trim();
            };
            rec.onerror = (event) => {
                const map = {
                    'not-allowed': 'Chưa được cấp quyền micro. Bấm ổ khóa trên thanh địa chỉ để cho phép.',
                    'service-not-allowed': 'Trình duyệt đang chặn dịch vụ nhận giọng nói.',
                    'no-speech': 'Không nghe thấy gì, em nói lại gần micro hơn nhé.',
                    'audio-capture': 'Không tìm thấy micro trên thiết bị.',
                    'network': 'Cần internet để nhận giọng nói.'
                };
                showToast('🎙️ ' + (map[event.error] || ('Lỗi micro: ' + event.error)));
            };
            rec.onend = () => {
                aiVoiceActive = false;
                if (finalText.trim()) { try { EduAIBadges.track('voice'); } catch (_) { } }
                btn?.classList.remove('bg-rose-600', 'text-white');
                hint?.classList.add('hidden');
                input?.focus();
            };

            aiVoiceRecognition = rec;
            try {
                rec.start();
            } catch (err) {
                showToast('⚠️ Không bật được micro: ' + (err?.message || 'lỗi'));
            }
        }

        // ===== AI TRẢ LỜI THEO DỮ LIỆU THẬT CỦA APP =====
        const AI_APP_GUIDE = [
            '[HƯỚNG DẪN SỬ DỤNG APP EDULEARN]',
            'Menu chính: Trang chủ | Khóa học (Toán 10, 11, 12) | Cộng đồng | Góc học tập | Thư viện.',
            'Góc phải trên: Đăng nhập / Đăng ký, ảnh đại diện (bấm để mở Quản lý tài khoản), Đăng xuất. Nút nổi góc dưới: "Hỏi trợ lý AI".',
            '- Trang chủ: giới thiệu khóa học, đồng hồ đếm ngược kỳ thi (bấm để đặt ngày), danh sách khóa Toán 10/11/12.',
            '- Khóa học: mở khóa Toán 10/11/12 → danh sách bài chia theo 6 chương. Bấm một bài để xem nội dung và làm câu hỏi trắc nghiệm của bài. Giáo viên có nút thêm bài trong từng chương, nút tạo câu hỏi trắc nghiệm, sửa/xóa bài và câu hỏi.',
            '- Cộng đồng: phòng chat chung của lớp (cần đăng nhập và có Firebase).',
            '- Góc học tập: Vẽ đồ thị (GeoGebra 2D/3D), Xác suất 3D (3 tab xúc xắc / đồng xu / bài tây + bảng thống kê + trợ lý AI xác suất), Phòng kiểm tra, Máy tính Casio fx-580VN X, Đổi đơn vị, Whiteboard.',
            '- Thư viện: giáo viên tải đề/tài liệu lên (pdf, docx, pptx, zip, ảnh; tối đa 2MB/file); học sinh xem và tải xuống.',
            '- Phòng kiểm tra: tạo đề từ ngân hàng câu hỏi hoặc đề giáo viên tự tạo; có chống thoát (toàn màn hình, đếm vi phạm), hết giờ tự nộp, nộp bài xem lại từng câu.',
            '- Máy tính Casio: mô phỏng fx-580VN X với MENU 1–12 (Tính toán, Số phức, Hệ đếm, Ma trận, Vectơ, Thống kê, Phân phối, Table, PT bậc 2, Bất PT, Tỉ lệ, SOLVE), đổi DEG/RAD, SHIFT/ALPHA, STO, ANS, biến A–F/X/Y/M, đổi phân số ⇔ thập phân. Nút chia sẻ trên máy tính gửi biểu thức sang ô chat AI.',
            '- Whiteboard: vẽ tay, tẩy, ghi chú, phóng to, lưu ảnh PNG.',
            '- Sổ tay lỗi sai + Daily Sprint: ghi lỗi sai và ôn lại theo chu kỳ 1–3–7 ngày; Sprint 5 phút mỗi ngày.',
            '- Trợ lý AI: hỏi bài; đính kèm tối đa 3 ảnh đề (tự nén); chụp ảnh trên điện thoại; nhập bằng giọng nói tiếng Việt; nút phóng to/thu nhỏ; chế độ "Gợi ý" (không cho đáp án) hoặc "Chi tiết"; nút Dừng khi đang trả lời; nút Sao chép câu trả lời. Nút "API Key" chỉ có ở khung Trợ lý Xác suất.',
            'AI bị khóa khi đang trong phòng kiểm tra.'
        ].join('\n');

        const AI_GROUNDING_RULES = [
            '[QUY TẮC BẮT BUỘC]',
            '1. Câu hỏi về app, dữ liệu, số liệu, bài học, câu hỏi, tài liệu, thao tác: CHỈ trả lời dựa trên khối [DỮ LIỆU THỰC TẾ] và [HƯỚNG DẪN SỬ DỤNG APP].',
            '2. Tuyệt đối không bịa tên bài, tên chương, số lượng, tên tài liệu hay đường dẫn không có trong dữ liệu. Không thấy thì nói "Mình không thấy dữ liệu này trong app" và chỉ vào đúng mục để kiểm tra.',
            '3. Hỏi cách làm: nêu từng bước bấm vào đâu theo menu ở trên, ngắn gọn.',
            '4. Không đọc lại nguyên khối dữ liệu, không nhắc rằng mình được cấp dữ liệu.',
            '5. Câu hỏi Toán: giải như bình thường, ưu tiên đề bài có sẵn trong app nếu khớp.'
        ].join('\n');

        const PAGE_NAME_MAP = {
            homePage: 'Trang chủ',
            lessonPage: 'Khóa học / Bài học',
            chatPage: 'Cộng đồng',
            probabilityPage: 'Xác suất 3D',
            examPage: 'Phòng kiểm tra'
        };

        function readJsonStorage(key, fallback) {
            try {
                const value = JSON.parse(localStorage.getItem(key) || 'null');
                return value === null ? fallback : value;
            } catch (e) {
                return fallback;
            }
        }

        function getVisiblePageId() {
            return Object.keys(PAGE_NAME_MAP).find(id => {
                const el = document.getElementById(id);
                return el && !el.classList.contains('hidden');
            }) || 'homePage';
        }

        // Ảnh chụp trạng thái thật của app, gửi kèm mỗi câu hỏi để AI không bịa số liệu
        function buildAppContextSnapshot() {
            const snap = {};
            const user = readJsonStorage('eduMathUser', null);
            const role = String(user?.role || user?.userRole || '').toLowerCase();
            snap.nguoiDung = user
                ? {
                    ten: user.name || user.fullName || user.username || 'Người dùng',
                    vaiTro: (role.includes('teacher') || role.includes('giáo')) ? 'giáo viên' : 'học sinh'
                }
                : { ten: 'chưa đăng nhập', vaiTro: 'khách' };
            snap.trangDangMo = PAGE_NAME_MAP[getVisiblePageId()];

            const courseKey = typeof currentCourseKey !== 'undefined' ? currentCourseKey : 'math12';
            const lessons = (typeof lessonsStore !== 'undefined' && lessonsStore[courseKey]) || [];
            const quizzes = (typeof quizzesStore !== 'undefined' && quizzesStore[courseKey]) || [];
            const chapters = (courseChapters && courseChapters[courseKey]) || [];

            snap.khoaDangChon = coursesData[courseKey]?.name || courseKey;
            snap.tongBaiCuaKhoa = lessons.length;
            snap.tongCauHoiCuaKhoa = quizzes.length;
            snap.baiDangMo = (() => {
                const opened = lessons.find(l => String(l.id) === String(currentLessonId));
                return opened ? String(opened.title || '').slice(0, 100) : null;
            })();
            snap.baiTheoChuong = chapters.map((name, i) => {
                const list = lessons.filter(l => Number(l.chapterId || 1) === i + 1);
                const titles = list.slice(0, 3).map(l => String(l.title || '').slice(0, 60));
                return `${i + 1}. ${name}: ${list.length} bài${titles.length ? ' — ' + titles.join(' | ') : ''}`;
            });
            snap.tatCaKhoa = Object.keys(coursesData).map(key => ({
                khoa: coursesData[key].name,
                soBai: ((lessonsStore && lessonsStore[key]) || []).length,
                soCauHoi: ((quizzesStore && quizzesStore[key]) || []).length
            }));

            if (typeof libraryItems !== 'undefined') {
                // Bật listener để lấy danh sách tài liệu thật (hàm tự bỏ qua nếu đã gắn hoặc chưa có Firebase)
                if (typeof initLibraryRealtimeListener === 'function') {
                    try { initLibraryRealtimeListener(); } catch (e) { /* bỏ qua */ }
                }
                snap.thuVien = {
                    soTaiLieu: libraryItems.length,
                    tenTaiLieu: libraryItems.slice(0, 5).map(it => String(it.name || it.fileName || 'tài liệu').slice(0, 60))
                };
            }

            if (typeof examState !== 'undefined') {
                const decks = readJsonStorage('eduCustomExamDecks', null);
                snap.phongThi = {
                    dangThi: Boolean(examState.active),
                    soCauDangThi: Array.isArray(examState.questions) ? examState.questions.length : 0,
                    soDeTuTao: decks ? (Array.isArray(decks) ? decks.length : Object.keys(decks).length) : 0
                };
            }

            if (typeof getProbabilityContextSummary === 'function' && typeof currentProbTab !== 'undefined') {
                try { snap.phongXacSuat = getProbabilityContextSummary().badge; } catch (e) { /* bỏ qua */ }
            }

            const mistakes = readJsonStorage('eduLearnMistakeNotebook_v1', []);
            snap.soTayLoiSai = Array.isArray(mistakes) ? mistakes.length : 0;
            return snap;
        }

        // ===== CHẾ ĐỘ TRẢ LỜI: GỢI Ý / CHI TIẾT =====
        let aiAnswerMode = 'full';
        try {
            aiAnswerMode = sessionStorage.getItem('eduLearnAIMode') === 'hint' ? 'hint' : 'full';
        } catch (e) { /* sessionStorage bị chặn */ }

        function setAIAnswerMode(mode) {
            aiAnswerMode = mode === 'hint' ? 'hint' : 'full';
            try { sessionStorage.setItem('eduLearnAIMode', aiAnswerMode); } catch (e) { /* bỏ qua */ }
            renderAIAnswerMode();
            showToast(aiAnswerMode === 'hint'
                ? '🎯 Chế độ gợi ý: AI chỉ dẫn hướng, không cho đáp án'
                : '📘 Chế độ chi tiết: AI giải đầy đủ từng bước');
        }

        function renderAIAnswerMode() {
            const hintBtn = document.getElementById('aiModeHintBtn');
            const fullBtn = document.getElementById('aiModeFullBtn');
            const on = 'px-1.5 py-0.5 rounded-md text-[10px] font-bold transition bg-white text-blue-600 shadow-2xs';
            const off = 'px-1.5 py-0.5 rounded-md text-[10px] font-bold transition text-slate-500';
            if (hintBtn) hintBtn.className = aiAnswerMode === 'hint' ? on : off;
            if (fullBtn) fullBtn.className = aiAnswerMode === 'full' ? on : off;
        }

        // ===== DỪNG GIỮA CHỪNG =====
        let aiAbortController = null;
        let aiStopRequested = false;
        let aiBusy = false;   // chặn gửi chồng câu hỏi khi AI đang trả lời

        function stopAIChat() {
            aiStopRequested = true;
            try { aiAbortController?.abort('user-cancel'); } catch (e) { /* bỏ qua */ }
        }

        // ===== SAO CHÉP CÂU TRẢ LỜI =====
        async function copyAIText(text, btn) {
            const raw = String(text || '');
            try {
                if (navigator.clipboard && window.isSecureContext) {
                    await navigator.clipboard.writeText(raw);
                } else {
                    const area = document.createElement('textarea');
                    area.value = raw;
                    area.style.position = 'fixed';
                    area.style.opacity = '0';
                    document.body.appendChild(area);
                    area.select();
                    document.execCommand('copy');
                    area.remove();
                }
                if (btn) {
                    const old = btn.innerHTML;
                    btn.innerHTML = '<i class="fa-solid fa-check"></i><span>Đã chép</span>';
                    setTimeout(() => { btn.innerHTML = old; }, 1500);
                }
            } catch (e) {
                showToast('⚠️ Không sao chép được, em bôi đen rồi Ctrl+C nhé');
            }
        }

        // ===== CASIO → Ô CHAT AI =====
        function openCasioForAI() {
            if (typeof toggleCasioWidget !== 'function') {
                showToast('⚠️ Chưa tải được máy tính Casio');
                return;
            }
            toggleCasioWidget(true);
            showToast('🧮 Bấm phím trên Casio, rồi bấm nút chia sẻ trên máy tính để gửi sang ô chat');
        }

        function casioSendToAI() {
            const state = (typeof c580State !== 'undefined') ? c580State : null;
            const expr = String(state?.expr || '').trim();
            const result = String(state?.result || '').trim();
            if (!expr && !result) {
                showToast('🧮 Máy tính đang trống');
                return;
            }
            const text = expr + (result ? ` = ${result}` : '');
            const input = document.getElementById('aiChatInput');
            if (!input) return;
            input.value = (input.value.trim() ? input.value.trim() + ' ' : '') + text;
            toggleAIChat(true);
            input.focus();
            showToast('✅ Đã gửi biểu thức sang ô chat AI');
            try { EduAIBadges.track('casio'); } catch (_) { }
        }

        // ====== LIÊN KẾT TRỢ LÝ AI ↔ CÔNG CỤ (đồ thị, xúc xắc, đồng xu, bài tây) ======
        // AI trả lời kèm 1 khối lệnh ẩn: <<ACTION>>{"tool":"graph","cmds":["f(x)=x^2"]}<<END>>
        // App tách khối này ra khỏi lời giải, rồi chỉ chạy các tool nằm trong danh sách cho phép bên dưới.
        const AI_TOOL_RULES = [
            '[CÔNG CỤ MINH HỌA — LIÊN KẾT NGẦM]',
            'Khi bài toán cần VẼ hoặc MÔ PHỎNG, hãy giải thích như bình thường rồi thêm ĐÚNG 1 dòng lệnh ở CUỐI câu trả lời (học sinh không nhìn thấy dòng này, app sẽ tự mở công cụ). Không nhắc tới dòng lệnh trong lời giải.',
            'Định dạng: <<ACTION>>{JSON}<<END>>. Chỉ dùng các tool sau:',
            '1. Vẽ đồ thị hàm số 2D (GeoGebra Graphing): {"tool":"graph","cmds":["f(x)=x^3-3x+1","g(x)=2x-1"],"view":[-5,-5,5,5]}. "cmds" là lệnh GeoGebra (hàm: f(x)=..., điểm: A=(1,2), tối đa 8 lệnh). "view" = [xmin,ymin,xmax,ymax], có thể bỏ.',
            '2. Hình học không gian 3D (GeoGebra 3D): {"tool":"geo3d","cmds":[...]}. Tối đa 30 lệnh GeoGebra CHÍNH XÁC, theo thứ tự: (a) điểm với tọa độ cụ thể (chọn hệ trục hợp lý: đáy nằm trong mặt Oxy, một đỉnh đáy là gốc O, dùng số cụ thể thay cho a), (b) Polygon / Segment, (c) điểm phụ (Midpoint, Intersect, Foot...), (d) đường, mặt, góc (Line, Plane, PerpendicularLine, Angle...). Cạnh bị khuất: SetLineStyle(tên,1) sau khi đặt tên cạnh, vd "sSA=Segment(S,A)". Ví dụ chóp S.ABCD đáy vuông cạnh 2, SA vuông góc đáy, SA=3: ["A=(0,0,0)","B=(2,0,0)","C=(2,2,0)","D=(0,2,0)","S=(0,0,3)","Polygon(A,B,C,D)","Polygon(S,A,B)","Polygon(S,B,C)","Polygon(S,C,D)","Polygon(S,D,A)","M=Midpoint(S,C)"]. Nếu học sinh đang xem hình và chỉ cần THÊM chi tiết, thêm trường "append":true để giữ hình cũ (dữ liệu app có mục geogebra liệt kê đối tượng đang có).',
            '3. Mô phỏng xúc xắc: {"tool":"dice","count":2,"rolls":1000,"event":"sum_7"}. count = 1 hoặc 2 viên; rolls = số lần tung (1–3 lần: tung có hoạt ảnh 3D, từ 4 lần trở lên: mô phỏng nhanh, tối đa 5000).',
            '4. Mô phỏng đồng xu: {"tool":"coin","count":2,"flips":500,"event":"any_head"}. count = 1 hoặc 2 đồng; flips tối đa 5000.',
            '5. Rút bài tây: {"tool":"card","draws":3,"replace":false,"event":"suit_hearts"}. draws từ 1 đến 10 rút có hoạt ảnh; lớn hơn 10 thì rút nhanh (không hoàn lại tối đa 52, có hoàn lại tối đa 5000).',
            'Với dice, coin, card có thể thêm "event" (biến cố A) và "eventB" (biến cố B, tùy chọn) để trang tự phân tích xác suất, xác suất có điều kiện, tính độc lập và vẽ đồ thị luật số lớn. Chỉ dùng đúng các mã sau:',
            '- dice 1 viên: even, odd, ge5, lt3, prime, div3, face_1..face_6.',
            '- dice 2 viên: sum_2..sum_12 (tổng bằng k), sum_ge10, sum_le4, sum_even, double, any6, first6, second6, first_even, prod_even, diff1.',
            '- coin 1 xu: head, tail. coin 2 xu: any_head, one_head, hh, ss, same, diff, first_head, second_head.',
            '- card: suit_hearts, suit_diamonds, suit_spades, suit_clubs, red, black, face, ace, num.',
            'Chỉ thêm lệnh khi học sinh thực sự cần hình/mô phỏng (đề có đồ thị, khảo sát hàm, tương giao, xác suất xúc xắc/đồng xu/bài, hình chóp/lăng trụ/khối đa diện). Với bài khảo sát hàm số hoặc hình không gian, hãy chủ động thêm lệnh để học sinh nhìn thấy hình. Câu hỏi lý thuyết thuần túy thì KHÔNG thêm. Không dùng tool nào khác, không bịa lệnh GeoGebra không chắc chắn.'
        ].join('\n');

        function extractAIActions(raw) {
            const actions = [];
            const re = /<<ACTION>>([\s\S]*?)<<END>>/g;
            let m;
            while ((m = re.exec(raw)) !== null) {
                try {
                    const json = m[1].replace(/```(?:json)?/gi, '').trim();
                    const a = JSON.parse(json);
                    if (a && typeof a === 'object' && typeof a.tool === 'string') actions.push(a);
                } catch (e) { /* lệnh hỏng: bỏ qua, vẫn hiện lời giải */ }
            }
            // Xóa cả khối bị cắt dở (khi câu trả lời chạm giới hạn độ dài)
            const text = raw.replace(/<<ACTION>>[\s\S]*?(<<END>>|$)/g, '').trim();
            return { text, actions: actions.slice(0, 1) };
        }

        function waitForEduGgb(cb, tries = 0) {
            if (eduGgbAppletInstance && typeof eduGgbAppletInstance.evalCommand === 'function') { cb(); return; }
            if (tries > 50) { showToast('⚠️ GeoGebra chưa tải xong. Em bấm nút "Mở lại" dưới câu trả lời nhé.'); return; }
            setTimeout(() => waitForEduGgb(cb, tries + 1), 300);
        }

        function sanitizeGgbCmds(list, max) {
            return (Array.isArray(list) ? list : [])
                .map(c => String(c).trim())
                .filter(c => c && c.length <= 200)
                .slice(0, max);
        }

        function clampInt(v, min, max, fallback) {
            const n = Math.floor(Number(v));
            return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
        }

        // Tung từng lần có hoạt ảnh (dùng khi số lần nhỏ)
        function aiRepeat(fn, times, gap) {
            let i = 0;
            const timer = setInterval(() => {
                if (i >= times) { clearInterval(timer); return; }
                fn(); i++;
            }, gap);
        }

        function runAIAction(a) {
            if (!a || typeof a.tool !== 'string') return false;
            if (typeof examState !== 'undefined' && examState.active) return false;   // đang thi: không mở công cụ

            switch (a.tool) {
                case 'graph':
                case 'geo3d': {
                    const is3d = a.tool === 'geo3d';
                    const cmds = sanitizeGgbCmds(a.cmds, is3d ? 30 : 8);
                    if (!cmds.length) return false;
                    const view = (!is3d && Array.isArray(a.view) && a.view.length === 4 && a.view.every(Number.isFinite)) ? a.view : null;
                    // Đang xem hình 3D và AI chỉ muốn THÊM chi tiết: vẽ tiếp, không dựng lại applet
                    const gm = document.getElementById('graphModal');
                    if (is3d && a.append && gm && !gm.classList.contains('hidden') && currentGraphMode === '3d' && eduGgbAppType === '3d' && eduGgbAppletInstance) {
                        cmds.forEach(eduGeoGebraCmd);
                        showToast('🧊 Đã thêm vào hình 3D hiện tại.');
                        return true;
                    }
                    eduGgbAppletInstance = null;                 // bắt buộc chờ applet mới, tránh vẽ vào applet cũ đã bị thay
                    if (is3d) { eduGgbAppType = '3d'; eduGgbSubType = '3d'; }
                    openGraphModal(is3d ? '3d' : '2d');
                    waitForEduGgb(() => {
                        cmds.forEach(eduGeoGebraCmd);
                        if (view) eduGeoGebraCmd(`ZoomIn(${view.join(',')})`);
                        showToast('📈 Đã vẽ sẵn xong. Đóng cửa sổ đồ thị để quay lại lời giải.');
                    });
                    return true;
                }
                case 'dice': {
                    const n = clampInt(a.rolls, 1, 5000, 100);
                    openProbabilityPage();
                    setTimeout(() => {
                        switchProbTab('dice');
                        if (a.count === 1 || a.count === 2) setDiceCount(a.count);
                        resetDiceStats();
                        if (n <= 3) aiRepeat(rollDice, n, 1300); else rollDiceBulk(n);
                        probApplyEventFromAI(a, n > 3);
                    }, 250);
                    return true;
                }
                case 'coin': {
                    const n = clampInt(a.flips, 1, 5000, 100);
                    openProbabilityPage();
                    setTimeout(() => {
                        switchProbTab('coin');
                        if (a.count === 1 || a.count === 2) setCoinCount(a.count);
                        resetCoinStats();
                        if (n <= 3) aiRepeat(flipCoin, n, 1300); else flipCoinBulk(n);
                        probApplyEventFromAI(a, n > 3);
                    }, 250);
                    return true;
                }
                case 'card': {
                    const n = clampInt(a.draws, 1, 5000, 1);
                    openProbabilityPage();
                    setTimeout(() => {
                        switchProbTab('card');
                        setDrawMode(!!a.replace);
                        resetDeckAndStats();
                        if (n <= 10) aiRepeat(drawCard, n, 750); else drawCardBulk(n);
                        probApplyEventFromAI(a, n > 10);
                    }, 250);
                    return true;
                }
                default:
                    return false;
            }
        }

        // Nút "Mở lại công cụ" dưới câu trả lời, để học sinh chạy lại sau khi đã đóng cửa sổ
        function attachAIActionChips(bubble, actions) {
            const labels = {
                graph: '📈 Mở lại đồ thị',
                geo3d: '🧊 Mở lại hình 3D',
                dice: '🎲 Chạy lại mô phỏng xúc xắc',
                coin: '🪙 Chạy lại mô phỏng đồng xu',
                card: '🃏 Rút lại bài'
            };
            const wrap = document.createElement('div');
            wrap.className = 'mt-2 flex flex-wrap gap-1.5';
            actions.forEach(a => {
                if (!labels[a.tool]) return;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition';
                btn.textContent = labels[a.tool];
                btn.onclick = () => runAIAction(a);
                wrap.appendChild(btn);
            });
            if (wrap.children.length) bubble.appendChild(wrap);
        }

        // ===== TRỢ LÝ AI v2: streaming + suy luận thích ứng + hỏi tiếp nhanh =====
        function aiLooksLikeMath(question, hasImages) {
            if (hasImages) return true;
            return /[\d=+\-*/^√∫∑π]|tính|giải|tìm|chứng minh|khảo sát|xác suất|đạo hàm|tích phân|nguyên hàm|hình|phương trình|bất|giới hạn|cực trị|thể tích|diện tích|số phức|ma trận|vectơ|log|sin|cos|tan/i.test(question || '');
        }

        // Câu trả lời cũ quá dài thì cắt bớt khi gửi lại làm lịch sử
        function aiTrimHistoryText(m) {
            const t = String(m.content || '');
            return m.role === 'user' || t.length <= AI_HISTORY_REPLY_CHARS ? t : t.slice(0, AI_HISTORY_REPLY_CHARS) + ' …[đã rút gọn]';
        }

        // Tách các sự kiện SSE ("data: {...}") từ luồng trả về của Gemini
        async function aiReadGeminiStream(response, onText) {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '', fullText = '', finishReason = '';
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const events = buffer.split(/\r?\n\r?\n/);
                buffer = events.pop();
                for (const ev of events) {
                    const dataLines = ev.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim());
                    if (!dataLines.length) continue;
                    let json;
                    try { json = JSON.parse(dataLines.join('')); } catch (e) { continue; }
                    if (json.error) throw new Error(json.error.message || 'Lỗi API');
                    const cand = json.candidates?.[0];
                    if (!cand) continue;
                    if (cand.finishReason) finishReason = cand.finishReason;
                    const piece = (cand.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
                    if (piece) { fullText += piece; onText(fullText); }
                }
            }
            return { text: fullText.trim(), finishReason };
        }

        function aiQuickAsk(text, switchMode) {
            if (aiBusy) { showToast('⏳ AI đang trả lời, em đợi chút nhé'); return; }
            if (switchMode) setAIAnswerMode(switchMode);
            const input = document.getElementById('aiChatInput');
            if (!input) return;
            input.value = text;
            sendAIChatMessage();
        }

        // Dãy nút "hỏi tiếp" dưới câu trả lời mới nhất
        function attachAIFollowUps(bubble, question) {
            document.querySelectorAll('#aiChatMessages .ai-followups').forEach(el => el.remove());
            const wrap = document.createElement('div');
            wrap.className = 'ai-followups mt-2 flex flex-wrap gap-1.5';
            const items = aiAnswerMode === 'hint'
                ? [
                    ['💡 Gợi ý thêm', () => aiQuickAsk('Em vẫn chưa nghĩ ra, cho em thêm một gợi ý nữa nhé (đừng nêu đáp án).')],
                    ['✅ Em thử làm, thầy/cô kiểm tra giúp', () => { const i = document.getElementById('aiChatInput'); if (i) { i.value = 'Em làm như sau: '; i.focus(); } }],
                    ['📘 Xem lời giải đầy đủ', () => aiQuickAsk('Cho em xem lời giải đầy đủ của bài này.', 'full')]
                ]
                : [
                    ['🔍 Giải thích kỹ hơn', () => aiQuickAsk('Em chưa hiểu rõ, thầy/cô giải thích kỹ hơn từng bước giúp em, chỗ nào khó thì lấy ví dụ đơn giản.')],
                    ['🎯 Cho bài tương tự', () => aiQuickAsk('Cho em một bài tương tự (cùng dạng, đổi số) để em tự luyện, chưa cần đưa đáp án.')],
                    ['📌 Công thức cần nhớ', () => aiQuickAsk('Tóm tắt ngắn gọn các công thức / kiến thức cần nhớ để làm dạng bài này.')],
                    ['✅ Kiểm tra lại đáp án', () => aiQuickAsk('Thầy/cô kiểm tra lại kết quả vừa rồi thật cẩn thận bằng một cách khác (thế ngược hoặc thử giá trị) và cho em biết có sai sót không.')]
                ];
            items.forEach(([label, fn]) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white text-slate-600 border border-slate-200 hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50 transition';
                btn.textContent = label;
                btn.onclick = fn;
                wrap.appendChild(btn);
            });
            bubble.appendChild(wrap);
        }

        function clearAIChat() {
            if (aiBusy) { stopAIChat(); }
            aiChatHistory = [];
            aiLastTurn = null;
            const list = document.getElementById('aiChatMessages');
            if (list) {
                list.innerHTML = '<div class="flex justify-start"><div class="chat-message text-left max-w-[100%] bg-white border border-slate-200 rounded-2xl rounded-tl-md px-4 py-3.5 text-sm leading-relaxed">Đã bắt đầu cuộc trò chuyện mới. Em cần hỏi gì nào?</div></div>';
            }
            clearAIPendingImages(true);
        }

        async function sendAIChatMessage(event) {
            event?.preventDefault();
            if (aiBusy) return;   // đang có câu hỏi chạy: bỏ qua lần gửi chồng (Enter nhiều lần)
            const input = document.getElementById('aiChatInput');
            const send = document.getElementById('aiChatSend');
            const question = input?.value.trim() || '';
            const images = aiPendingImages.slice();
            if ((!question && !images.length) || !send) return;

            const apiKey = getGeminiKey();
            if (!apiKey && !GEMINI_PROXY_URL) {
                appendAIChatMessage('⚠️ Chưa có Gemini API Key. Bấm nút "API Key" ở khung Trợ lý AI Xác suất (hoặc gán GEMINI_API_KEY trong file) rồi thử lại.', 'assistant', true);
                return;
            }

            if (aiVoiceActive && aiVoiceRecognition) aiVoiceRecognition.stop();

            document.querySelectorAll('#aiChatMessages .ai-followups').forEach(el => el.remove());
            const userBubble = appendAIChatMessage(question || '📷 Đề bài trong ảnh', 'user');
            if (userBubble && images.length) {
                const strip = document.createElement('div');
                strip.className = 'flex flex-wrap gap-1.5 mt-2';
                images.forEach(img => {
                    const thumb = document.createElement('img');
                    thumb.src = img.preview;
                    thumb.alt = 'Ảnh đã gửi';
                    thumb.className = 'w-16 h-16 rounded-lg object-cover border border-white/40';
                    strip.appendChild(thumb);
                });
                userBubble.appendChild(strip);
            }

            input.value = '';
            clearAIPendingImages(false);   // giữ preview cho thumbnail trong bong bóng vừa gửi
            aiStopRequested = false;
            aiBusy = true;
            send.disabled = true;
            send.classList.add('hidden');
            document.getElementById('aiChatStop')?.classList.remove('hidden');
            const pending = appendAIChatMessage('Đang suy nghĩ...', 'assistant', true);

            // Bong bóng "đang gõ" — cập nhật dần khi AI trả lời
            let liveRow = null, liveBody = null, lastMathAt = 0, lastShown = '';
            const liveStrip = t => t.replace(/<<ACTION>>[\s\S]*?(<<END>>|$)/g, '').replace(/<<[A-Z]*$/, '').trim();
            const ensureLive = () => {
                if (liveRow) return;
                pending?.parentElement?.remove();
                liveRow = document.createElement('div');
                liveRow.className = 'flex justify-start';
                const b = document.createElement('div');
                b.className = 'chat-message max-w-[100%] rounded-2xl rounded-tl-md px-4 py-3.5 text-sm shadow-sm bg-white border border-slate-200 text-slate-700';
                liveBody = document.createElement('div');
                b.appendChild(liveBody);
                liveRow.appendChild(b);
                document.getElementById('aiChatMessages')?.appendChild(liveRow);
            };
            const paintLive = (text, forceMath) => {
                const shown = liveStrip(text);
                if (!shown || shown === lastShown) return;
                lastShown = shown;
                ensureLive();
                liveBody.innerHTML = formatAIChatText(shown);
                const now = Date.now();
                if ((forceMath || now - lastMathAt > 450) && typeof window.renderMathInElement === 'function') {
                    lastMathAt = now;
                    try {
                        window.renderMathInElement(liveBody, {
                            delimiters: [
                                { left: '$$', right: '$$', display: true },
                                { left: '$', right: '$', display: false },
                                { left: '\\(', right: '\\)', display: false },
                                { left: '\\[', right: '\\]', display: true }
                            ],
                            throwOnError: false
                        });
                    } catch (e) { /* bỏ qua */ }
                }
                const list = document.getElementById('aiChatMessages');
                if (list) list.scrollTop = list.scrollHeight;
            };

            let reply = '';
            let finishReason = '';
            try {
                const courseName = coursesData[currentCourseKey]?.name || 'Toán THPT';
                let appContext = '{}';
                try { appContext = JSON.stringify(buildAppContextSnapshot()); } catch (e) { appContext = '{}'; }

                const userParts = [{
                    text: `[DỮ LIỆU THỰC TẾ TRONG APP — chỉ đọc, không được bịa thêm]\n${appContext}\n[HẾT DỮ LIỆU]\n\n[Môn học hiện tại: ${courseName}]\n${question || 'Hãy đọc đề bài trong ảnh và giải giúp em.'}`
                }];
                images.forEach(img => userParts.push({ inlineData: { mimeType: img.mimeType, data: img.data } }));

                const contents = [
                    ...aiChatHistory.slice(-AI_HISTORY_TURNS).map(m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: aiTrimHistoryText(m) }] })),
                    { role: 'user', parts: userParts }
                ];

                const isMath = aiLooksLikeMath(question, images.length > 0);
                const systemText = [
                    AI_SCOPE_INSTRUCTION,
                    AI_TEACHING_STYLE,
                    AI_APP_GUIDE,
                    AI_GROUNDING_RULES,
                    AI_TOOL_RULES,
                    aiAnswerMode === 'hint'
                        ? 'CHẾ ĐỘ GỢI Ý: chỉ nêu hướng làm và câu hỏi dẫn dắt, TUYỆT ĐỐI không đưa đáp án cuối cùng.'
                        : 'CHẾ ĐỘ CHI TIẾT: giải đầy đủ từng bước theo cấu trúc đã nêu.'
                ].join('\n\n');

                const fallbackModels = GEMINI_FALLBACK_MODELS.filter(m => m && m.name);
                let lastError = null;
                let gotAnswer = false;

                for (let mi = 0; mi < fallbackModels.length && !gotAnswer; mi++) {
                    const modelEntry = fallbackModels[mi];
                    const modelName = modelEntry.name;

                    // Bài toán thì cho AI "nghĩ" trước khi viết → đúng hơn; câu hỏi app thì trả lời ngay
                    const generationConfig = {
                        temperature: isMath ? 0.25 : 0.5,
                        maxOutputTokens: modelEntry.thinking && isMath ? 8192 : 4096
                    };
                    if (modelEntry.thinking) {
                        generationConfig.thinkingConfig = { thinkingBudget: isMath ? (aiAnswerMode === 'hint' ? 1024 : 2048) : 0 };
                    }

                    const baseBody = { systemInstruction: { parts: [{ text: systemText }] }, contents, generationConfig };
                    const useStream = !GEMINI_PROXY_URL;
                    const endpoint = GEMINI_PROXY_URL
                        ? GEMINI_PROXY_URL
                        : `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
                    const payload = GEMINI_PROXY_URL ? { model: modelName, ...baseBody } : baseBody;

                    const controller = new AbortController();
                    aiAbortController = controller;
                    // Chờ byte đầu tối đa 45s (model "nghĩ"), sau đó mỗi đoạn tiếp theo tối đa 30s
                    let timeoutId = setTimeout(() => controller.abort('timeout'), 45000);
                    const bump = () => { clearTimeout(timeoutId); timeoutId = setTimeout(() => controller.abort('timeout'), 30000); };

                    try {
                        const response = await fetch(endpoint, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload),
                            signal: controller.signal
                        });

                        if (!response.ok) {
                            clearTimeout(timeoutId);
                            let msg = `Lỗi API (${response.status})`;
                            try { const j = await response.json(); msg = j.error?.message || msg; } catch (e) { /* bỏ qua */ }
                            throw new Error(msg);
                        }

                        if (useStream && response.body) {
                            const r = await aiReadGeminiStream(response, t => { bump(); reply = t; paintLive(t, false); });
                            reply = r.text; finishReason = r.finishReason;
                        } else {
                            const json = await response.json();
                            const cand = json.candidates?.[0] || {};
                            finishReason = cand.finishReason || '';
                            reply = (cand.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
                        }
                        clearTimeout(timeoutId);
                        gotAnswer = true;
                    } catch (err) {
                        clearTimeout(timeoutId);
                        if (aiStopRequested) throw new Error('__AI_STOPPED__');
                        const errText = String(err?.message || err || '').toLowerCase();
                        const isTimeout = err?.name === 'AbortError' || err?.name === 'TimeoutError' || errText === 'timeout' || errText.includes('abort');

                        // Đã nhận được một phần câu trả lời rồi mới đứt: giữ phần đã có
                        if (reply && reply.length > 40) { finishReason = finishReason || 'INTERRUPTED'; gotAnswer = true; break; }

                        if (isTimeout) throw new Error('AI phản hồi quá lâu. Em bấm gửi lại giúp thầy/cô nhé.');

                        lastError = err;
                        const canRetry = /high demand|overloaded|unavailable|no longer available|deprecated|503|429|500|quota|not found|rate/.test(errText);
                        if (!canRetry) throw err;
                        reply = '';
                    }
                }

                if (!gotAnswer) throw lastError || new Error('Hệ thống AI đang bận, em thử lại sau vài giây nhé.');

                pending?.parentElement?.remove();
                liveRow?.remove();

                if (!reply) {
                    const blockers = {
                        SAFETY: 'Nội dung bị bộ lọc an toàn của Google chặn. Em diễn đạt lại câu hỏi giúp thầy/cô nhé.',
                        RECITATION: 'Câu trả lời bị chặn vì trùng nội dung có bản quyền. Em hỏi theo cách khác nhé.',
                        BLOCKLIST: 'Câu hỏi chứa nội dung bị chặn. Em đổi cách hỏi nhé.',
                        PROHIBITED_CONTENT: 'Câu hỏi chứa nội dung bị chặn. Em đổi cách hỏi nhé.',
                        MAX_TOKENS: 'Câu trả lời bị cắt vì quá dài. Em bấm gửi lại, mình sẽ viết ngắn hơn.'
                    };
                    appendAIChatMessage(blockers[finishReason] || 'Thầy/cô chưa nhận được phản hồi, em thử hỏi lại nhé.', 'assistant', true);
                    return;
                }

                const parsedReply = extractAIActions(reply);
                const shownReply = parsedReply.text || (parsedReply.actions.length ? 'Mình đã mở công cụ minh họa cho em rồi nhé 👇' : reply);
                const replyBubble = appendAIChatMessage(shownReply, 'assistant');
                if (replyBubble && parsedReply.actions.length) {
                    attachAIActionChips(replyBubble, parsedReply.actions);
                    parsedReply.actions.forEach(runAIAction);
                }
                if (replyBubble && (isMath || parsedReply.actions.length)) attachAIFollowUps(replyBubble, question);

                if (finishReason === 'MAX_TOKENS') {
                    appendAIChatMessage('✂️ Câu trả lời bị cắt do giới hạn độ dài. Em nhắn "viết tiếp" để mình làm nốt nhé.', 'assistant', true);
                } else if (finishReason === 'INTERRUPTED') {
                    appendAIChatMessage('⚠️ Kết nối bị gián đoạn nên câu trả lời có thể chưa đủ. Em nhắn "viết tiếp" nhé.', 'assistant', true);
                }
                aiChatHistory.push({ role: 'user', content: question ? question + (images.length ? ` (kèm ${images.length} ảnh)` : '') : `Ảnh đề bài (${images.length} ảnh)` }, { role: 'assistant', content: shownReply });
                aiLastTurn = { question, hadImages: images.length > 0 };
                try { EduAIBadges.track('answer', { images: images.length, mode: aiAnswerMode, actions: parsedReply.actions.length }); } catch (_) { }
            } catch (error) {
                pending?.parentElement?.remove();
                if (error?.message === '__AI_STOPPED__') {
                    // Giữ lại phần AI đã viết được trước khi bị dừng
                    const partial = liveStrip(reply);
                    liveRow?.remove();
                    if (partial) {
                        appendAIChatMessage(partial, 'assistant');
                        aiChatHistory.push({ role: 'user', content: question || '(ảnh đề bài)' }, { role: 'assistant', content: partial });
                    }
                    appendAIChatMessage('⏹️ Đã dừng trả lời theo yêu cầu.', 'assistant', true);
                } else {
                    liveRow?.remove();
                    const reason = error?.message || String(error || '') || 'không rõ nguyên nhân';
                    appendAIChatMessage(`❌ Lỗi kết nối AI: ${reason}`, 'assistant');
                }
            } finally {
                aiAbortController = null;
                aiStopRequested = false;
                aiBusy = false;
                send.classList.remove('hidden');
                document.getElementById('aiChatStop')?.classList.add('hidden');
                send.disabled = false;
                input?.focus();
            }
        }
