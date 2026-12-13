// src/services/authApi.js
import api from './api';

// Share concurrent reads only. Completed responses are never cached, so refreshes
// still see room changes, payments and account updates immediately.
const pendingProfiles = new Map();
const readProfile = () => {
    const identity = JSON.stringify([localStorage.getItem('accessToken'), localStorage.getItem('adminTestAccount')]);
    if (!pendingProfiles.has(identity)) {
        const request = api.get('/auth/me').then((response) => response.data).finally(() => {
            if (pendingProfiles.get(identity) === request) pendingProfiles.delete(identity);
        });
        pendingProfiles.set(identity, request);
    }
    return pendingProfiles.get(identity);
};

export const authApi = {
    login: async (username, password) => {
        // Gọi lên route POST /api/v1/auth/login của Backend
        const response = await api.post('/auth/login', { username, password });
        return response.data; // Trả về data gồm: token và thông tin user
    },
    me: readProfile,
    adminTestAccounts: async () => (await api.get('/auth/admin-test/accounts', { skipAdminTestMode: true })).data,
    updateMyContact: async (contact) => (await api.patch('/auth/me/contact', contact)).data,
    changeMyPassword: async (passwords) => (await api.patch('/auth/me/password', passwords)).data,
    requestPasswordReset: async (identifier) => (await api.post('/auth/forgot-password', { identifier })).data,
    resetPassword: async (payload) => (await api.post('/auth/reset-password', payload)).data,
};
