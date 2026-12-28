import type { BoardView } from '@/components/whiteboard/types';

/** Two fixed boards for the sample page: nothing here comes from the AI or the server. */
export interface Sample {
    id: 'map-en' | 'steps-vi';
    name: string;
    /** The passage the board is about, as the header of the board shows it. */
    passage: string;
    board: BoardView;
    /** What fills the empty box once it is answered. */
    answer: string;
    /** Lines of the lesson, for the column beside the board. */
    lesson: { at: string; text: string }[];
}

export const SAMPLES: Sample[] = [
    {
        id: 'map-en',
        name: 'English map',
        passage: '12:10 to 13:15',
        answer: 'Launches Executors',
        board: {
            shape: 'map',
            question: 'The Driver asks for resources. What does the Cluster Manager do next?',
            slotPartId: 'slot',
            parts: [
                { id: 'driver', title: 'Driver', note: 'splits the work into tasks', source: 'lesson', at: '12:49' },
                { id: 'manager', title: 'Cluster Manager', note: 'gives out resources', source: 'lesson', at: '12:24' },
                { id: 'slot', title: '?', note: '', source: 'lesson', at: '12:38' },
                { id: 'tasks', title: 'Tasks', note: 'go out to be run', source: 'lesson', at: '13:02' },
            ],
            links: [
                { from: 'driver', to: 'manager', label: 'asks for resources' },
                { from: 'manager', to: 'slot', label: 'then it' },
                { from: 'slot', to: 'tasks', label: 'so these can run' },
                { from: 'driver', to: 'tasks', label: 'sends' },
            ],
        },
        lesson: [
            { at: '12:10', text: 'When you submit your application, the first thing that starts is the driver.' },
            { at: '12:24', text: 'The driver talks to the cluster manager and asks for resources.' },
            { at: '12:38', text: 'The cluster manager launches executors on the worker nodes.' },
            { at: '12:49', text: 'The driver turns your code into stages and splits those into tasks.' },
            { at: '13:02', text: 'The tasks go out to the executors, and they report back.' },
        ],
    },
    {
        id: 'steps-vi',
        name: 'Vietnamese chain of steps',
        passage: '06:10 đến 07:05',
        answer: 'Nước rút',
        board: {
            shape: 'steps',
            question: 'Ngô Quyền chờ điều gì rồi mới đánh mạnh?',
            slotPartId: 'slot',
            parts: [
                { id: 'a', title: 'Đóng cọc', note: 'cọc nhọn dưới lòng sông', source: 'lesson', at: '06:10' },
                { id: 'b', title: 'Triều lên', note: 'nước che cọc, thuyền nhẹ nhử địch', source: 'lesson', at: '06:22' },
                { id: 'slot', title: '?', note: '', source: 'lesson', at: '06:44' },
                { id: 'c', title: 'Địch rút chạy', note: 'thuyền nặng vướng cọc', source: 'lesson', at: '06:53' },
            ],
            links: [
                { from: 'a', to: 'b', label: '' },
                { from: 'b', to: 'slot', label: '' },
                { from: 'slot', to: 'c', label: '' },
            ],
        },
        lesson: [
            { at: '06:10', text: 'Ngô Quyền cho đẽo cọc gỗ lớn, bịt sắt nhọn rồi đóng xuống lòng sông.' },
            { at: '06:22', text: 'Khi triều lên thì bãi cọc bị ngập hết, không ai nhìn thấy.' },
            { at: '06:31', text: 'Ông cho thuyền nhẹ ra khiêu chiến rồi giả thua để nhử quân Nam Hán.' },
            { at: '06:44', text: 'Đến khi nước triều rút thì quân ta mới quay lại đánh mạnh.' },
            { at: '06:53', text: 'Thuyền Nam Hán to nặng, chạy ra biển thì vướng vào cọc.' },
        ],
    },
];
