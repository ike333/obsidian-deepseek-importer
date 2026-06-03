const { Plugin, Notice, Modal, Setting, requestUrl } = require('obsidian');

class DeepSeekImporterPlugin extends Plugin {
    async onload() {
        // 左侧 Ribbon 图标
        this.addRibbonIcon('download', '从 DeepSeek 导入对话', () => {
            new DeepSeekImportModal(this.app, this).open();
        });

        // Ctrl/Cmd + P 命令
        this.addCommand({
            id: 'import-from-deepseek',
            name: '从 DeepSeek 导入对话',
            callback: () => {
                new DeepSeekImportModal(this.app, this).open();
            }
        });

        console.log('[DeepSeek Importer] 插件已加载');
    }

    async importConversation(formattedText) {
        const activeFile = this.app.workspace.getActiveFile();

        if (!activeFile) {
            // 没有打开的笔记，创建新笔记
            const now = new Date();
            const pad = (n) => String(n).padStart(2, '0');
            const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
            const timeStr = `${pad(now.getHours())}-${pad(now.getMinutes())}`;
            const fileName = `DeepSeek 对话 ${dateStr} ${timeStr}`;
            try {
                const file = await this.app.vault.create(fileName + '.md', formattedText);
                await this.app.workspace.getLeaf(false).openFile(file);
                new Notice('已创建新笔记并导入对话');
            } catch (err) {
                new Notice('创建笔记失败: ' + err.message);
            }
            return;
        }

        // 追加到当前笔记
        let content = await this.app.vault.read(activeFile);
        const newContent = content + '\n\n' + formattedText;
        await this.app.vault.modify(activeFile, newContent);
        new Notice('已追加对话到当前笔记');
    }
}

class DeepSeekImportModal extends Modal {
    constructor(app, plugin) {
        super(app);
        this.plugin = plugin;
        this.shareInput = '';
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass('deepseek-import-modal');

        contentEl.createEl('h2', { text: '从 DeepSeek 导入对话' });

        const steps = contentEl.createDiv({ cls: 'deepseek-steps' });
        steps.createEl('p', { text: '1. 在 DeepSeek 网页版中，点击对话右上角的「分享」按钮' });
        steps.createEl('p', { text: '2. 复制分享链接（格式：https://chat.deepseek.com/share/xxxxx）' });
        steps.createEl('p', { text: '3. 粘贴到下方输入框，点击「导入」' });

        new Setting(contentEl)
            .setName('分享链接')
            .addText(text => {
                text.setPlaceholder('https://chat.deepseek.com/share/xxxxx')
                    .setValue(this.shareInput)
                    .onChange(value => this.shareInput = value);
                text.inputEl.style.width = '100%';
            });

        const btnRow = contentEl.createDiv({ cls: 'deepseek-btn-row' });
        const importBtn = btnRow.createEl('button', {
            text: '导入对话',
            cls: 'mod-cta deepseek-import-btn'
        });
        importBtn.addEventListener('click', () => this.doImport());
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }

    async doImport() {
        let shareId = this.shareInput.trim();

        // 从 URL 中提取 share_id
        const match = shareId.match(/share\/([a-zA-Z0-9_-]+)/);
        if (match) {
            shareId = match[1];
        }

        if (!shareId || shareId.length < 5) {
            new Notice('请输入有效的分享链接');
            return;
        }

        new Notice('正在获取对话内容...');

        try {
            const response = await requestUrl({
                url: `https://chat.deepseek.com/api/v0/share/content?share_id=${encodeURIComponent(shareId)}`,
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                }
            });

            const data = response.json;
            console.log('[DeepSeek Importer] API 响应:', JSON.stringify(data, null, 2));

            const formatted = this.formatConversation(data);
            if (!formatted) {
                new Notice('无法解析对话内容，请按 Ctrl+Shift+I 查看控制台日志');
                return;
            }

            await this.plugin.importConversation(formatted);
            this.close();
        } catch (err) {
            console.error('[DeepSeek Importer] 请求失败:', err);
            new Notice('获取失败: ' + (err.message || '未知错误'));
        }
    }

    formatConversation(data) {
        try {
            const bizData = data?.data?.biz_data;

            // 格式1（实测）: data.data.biz_data.messages[]
            if (bizData?.messages && Array.isArray(bizData.messages)) {
                return this.formatFromMessages(bizData.messages);
            }

            // 格式2: data.data.biz_data.chat_sessions[].chat_topics[].fragments[]
            if (bizData?.chat_sessions) {
                return this.formatFromSessions(bizData.chat_sessions);
            }

            // 格式3: data.data.chat_sessions[]
            if (data?.data?.chat_sessions) {
                return this.formatFromSessions(data.data.chat_sessions);
            }

            // 格式4: data.data 直接包含 fragments
            if (data?.data?.fragments) {
                return this.formatFromFragments(data.data.fragments);
            }

            // 格式5: mapping 结构（官方导出格式）
            if (data?.data?.mapping || data?.mapping) {
                return this.formatFromMapping(data?.data?.mapping || data?.mapping);
            }

            console.error('[DeepSeek Importer] 未知的数据结构:', JSON.stringify(data, null, 2));
            return null;
        } catch (err) {
            console.error('[DeepSeek Importer] 格式化错误:', err);
            return null;
        }
    }

    // 格式1: messages[] 结构（分享 API 实际返回格式）
    formatFromMessages(messages) {
        let result = '';

        let currentQuestion = '';
        let currentThinking = '';
        let currentAnswer = '';

        for (const msg of messages) {
            const role = (msg.role || '').toUpperCase();
            const content = msg.content || '';
            const thinkingContent = msg.thinking_content || '';

            if (role === 'USER') {
                // 保存上一轮
                if (currentQuestion || currentAnswer) {
                    result += `# 问题\n\n${currentQuestion}\n\n`;
                    if (currentThinking) {
                        result += `# 思考\n\n> ${currentThinking.replace(/\n/g, '\n> ')}\n\n`;
                    }
                    result += `# 回答\n\n${currentAnswer}\n\n`;
                    result += '---\n\n';
                }
                currentQuestion = content;
                currentThinking = '';
                currentAnswer = '';
            } else if (role === 'ASSISTANT') {
                currentAnswer = content;
                if (thinkingContent) {
                    currentThinking = thinkingContent;
                }
            }
        }

        // 最后一轮
        if (currentQuestion || currentAnswer) {
            result += `# 问题\n\n${currentQuestion}\n\n`;
            if (currentThinking) {
                result += `# 思考\n\n> ${currentThinking.replace(/\n/g, '\n> ')}\n\n`;
            }
            result += `# 回答\n\n${currentAnswer}\n\n`;
        }

        return result || null;
    }

    formatFromSessions(sessions) {
        let result = '';

        for (const session of sessions) {
            const topics = session.chat_topics || [];

            for (const topic of topics) {
                const fragments = topic.fragments || [];
                let question = '';
                let thinking = '';
                let answer = '';

                for (const frag of fragments) {
                    const fragType = frag.type || '';
                    const fragContent = frag.content || '';

                    if (fragType === 'REQUEST') {
                        question = fragContent;
                    } else if (fragType === 'THINK') {
                        thinking = fragContent;
                    } else if (fragType === 'RESPONSE') {
                        answer = fragContent;
                    }
                }

                if (question || answer) {
                    result += `# 问题\n\n${question}\n\n`;
                    if (thinking) {
                        result += `# 思考\n\n> ${thinking.replace(/\n/g, '\n> ')}\n\n`;
                    }
                    result += `# 回答\n\n${answer}\n\n`;
                    result += '---\n\n';
                }
            }
        }

        return result || null;
    }

    formatFromFragments(fragments) {
        let result = '';
        let question = '';
        let thinking = '';
        let answer = '';

        for (const frag of fragments) {
            const fragType = frag.type || '';
            const fragContent = frag.content || '';

            if (fragType === 'REQUEST') {
                // 先保存上一轮
                if (question || answer) {
                    result += `# 问题\n\n${question}\n\n`;
                    if (thinking) {
                        result += `# 思考\n\n> ${thinking.replace(/\n/g, '\n> ')}\n\n`;
                    }
                    result += `# 回答\n\n${answer}\n\n`;
                    result += '---\n\n';
                }
                question = fragContent;
                thinking = '';
                answer = '';
            } else if (fragType === 'THINK') {
                thinking = fragContent;
            } else if (fragType === 'RESPONSE') {
                answer = fragContent;
            }
        }

        // 最后一轮
        if (question || answer) {
            result += `# 问题\n\n${question}\n\n`;
            if (thinking) {
                result += `# 思考\n\n> ${thinking.replace(/\n/g, '\n> ')}\n\n`;
            }
            result += `# 回答\n\n${answer}\n\n`;
        }

        return result || null;
    }

    formatFromMapping(mapping) {
        let result = '';

        const messages = [];
        for (const [nodeId, node] of Object.entries(mapping || {})) {
            if (nodeId === 'root' || !node?.message) continue;

            const fragments = node.message.fragments || [];
            let role = 'unknown';
            let contentParts = [];

            for (const frag of fragments) {
                const fragType = frag.type || '';
                const fragContent = frag.content || '';

                if (fragType === 'REQUEST') role = 'user';
                else if (fragType === 'RESPONSE') role = 'assistant';
                else if (fragType === 'THINK') role = 'thinking';

                if (fragContent) contentParts.push({ type: fragType, content: fragContent });
            }

            if (contentParts.length > 0 && role !== 'unknown') {
                messages.push({
                    role,
                    parts: contentParts,
                    created_at: node.message.inserted_at
                });
            }
        }

        // 按轮次组织
        let currentQuestion = '';
        let currentThinking = '';
        let currentAnswer = '';

        for (const msg of messages) {
            if (msg.role === 'user') {
                // 保存上一轮
                if (currentQuestion || currentAnswer) {
                    result += `# 问题\n\n${currentQuestion}\n\n`;
                    if (currentThinking) {
                        result += `# 思考\n\n> ${currentThinking.replace(/\n/g, '\n> ')}\n\n`;
                    }
                    result += `# 回答\n\n${currentAnswer}\n\n`;
                    result += '---\n\n';
                }
                currentQuestion = msg.parts.map(p => p.content).join('\n');
                currentThinking = '';
                currentAnswer = '';
            } else if (msg.role === 'thinking') {
                currentThinking = msg.parts.map(p => p.content).join('\n');
            } else if (msg.role === 'assistant') {
                currentAnswer = msg.parts.map(p => p.content).join('\n');
            }
        }

        // 最后一轮
        if (currentQuestion || currentAnswer) {
            result += `# 问题\n\n${currentQuestion}\n\n`;
            if (currentThinking) {
                result += `# 思考\n\n> ${currentThinking.replace(/\n/g, '\n> ')}\n\n`;
            }
            result += `# 回答\n\n${currentAnswer}\n\n`;
        }

        return result || null;
    }
}

module.exports = DeepSeekImporterPlugin;
