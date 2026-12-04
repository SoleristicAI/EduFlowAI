const ADMIN_THEME_KEY = 'admin_theme';
export const ADMIN_THEME_EVENT = 'eduflow-admin-theme-change';

// Default 'light' rahega jab tak admin khud Dark Mode ON na kare
export const getAdminDarkMode = () => {
    try {
        return localStorage.getItem(ADMIN_THEME_KEY) === 'dark';
    } catch {
        return false;
    }
};

export const applyAdminThemeToDom = (isDark) => {
    if (isDark) {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
};

export const setAdminDarkMode = (isDark) => {
    try {
        localStorage.setItem(ADMIN_THEME_KEY, isDark ? 'dark' : 'light');
    } catch (_) {}
    applyAdminThemeToDom(isDark);
    window.dispatchEvent(new CustomEvent(ADMIN_THEME_EVENT, { detail: { isDark } }));
};