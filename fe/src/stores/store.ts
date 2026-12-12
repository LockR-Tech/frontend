import { configureStore } from '@reduxjs/toolkit'
import { setupListeners } from '@reduxjs/toolkit/query'
import { baseApi } from './baseAPi'
import i18n from '~/utils/i18n'

export const store = configureStore({
    reducer:{
        [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(baseApi.middleware),
    
});

// Bật refetchOnFocus / refetchOnReconnect của RTK Query: không gọi hàm này thì hai cờ đó (nhật ký thao tác, hoàn
// tiền… đang dùng) không có tác dụng — quay lại tab hay có mạng lại vẫn hiện dữ liệu cũ.
setupListeners(store.dispatch)

// Chữ server đã dịch theo ngôn ngữ lúc tải (header X-App-Language) ⇒ đổi ngôn ngữ thì tải lại dữ liệu.
i18n.on('languageChanged', () => {
    store.dispatch(baseApi.util.resetApiState())
})

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch

