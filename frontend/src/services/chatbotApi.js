import api from './api';

export const chatbotApi = {
  sendMessage: async (message, signal) => {
    const response = await api.post('/chatbot/message', { message }, { signal, timeout: 45000 });
    const answer = response.data?.data?.answer;
    if (!response.data?.success || typeof answer !== 'string' || !answer.trim()) {
      throw new Error('Chatbot chưa trả về câu trả lời. Vui lòng thử lại.');
    }
    return answer;
  },
};
