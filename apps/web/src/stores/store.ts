import { configureStore } from '@reduxjs/toolkit';
import selectedNodeSlice from './features/mindmap/selectedNodeSlice';
import inputSetSlice from './features/inputSet/inputSetSlice';
import pomodoroSlice from './features/pomodoro/pomodoroSlice';
import isEditingMindmapSlice from './features/mindmap/isEditingMindmapSlice';
import packageSlice from './features/package/packageSlice';

export const makeStore = () => {
    return configureStore({
        reducer: {
            selectedNodeSlice: selectedNodeSlice,

            isEditingMindmapSlice: isEditingMindmapSlice,

            inputSet: inputSetSlice,

            pomodoro: pomodoroSlice,

            package: packageSlice,
        },
        devTools: process.env.NODE_ENV !== 'production',
    });
};

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
