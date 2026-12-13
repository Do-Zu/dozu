import axios from 'axios';
import { getTimestampWithClientOffset } from '@/utils';
import { launchTokenHeaders } from '@/lib/desktop-target';

const BASE_URL_MAI_API = process.env.NEXT_PUBLIC_API_URL;

const Axios = axios.create({
    baseURL: `${BASE_URL_MAI_API}/api`,
    // attach headers in requestInterceptor later
    // headers: {
    //     'Content-Type': 'application/json',
    // },
});

Axios.defaults.withCredentials = true;

// Request Interceptor
const requestInterceptor = Axios.interceptors.request.use(
    async (config) => {
        if (!(config.data instanceof FormData)) {
            config.headers['Content-Type'] = 'application/json';
        }

        // The Desktop App's per-launch token: the Local Service refuses every /api request without it.
        // Only requests made with this client (the Local Service) carry it; none in the Website build.
        Object.assign(config.headers, launchTokenHeaders());

        const { timestamp, timezone } = getTimestampWithClientOffset();

        config.headers['X-Timestamp'] = timestamp;
        config.headers['X-Timezone'] = timezone;

        return config;
    },
    (error) => {
        // Handle request error
        console.error('Request Error:', error);
        return Promise.reject(error);
    },
);

// Response Interceptor
const responseInterceptor = Axios.interceptors.response.use(
    (response) => {
        // Optionally, log the response for debugging

        // You can transform the response here if needed, e.g., formatting data globally
        // For example, you can transform all response data to lowercase if required
        // response.data = response.data.toLowerCase();

        return response;
    },
    async (error) => {
        // Global Error Handling: Catch specific error status codes and handle them
        if (error.response) {
            // Handle errors based on HTTP status codes (e.g., 500 Server Error)
            if (error.response.status === 500) {
                console.error('Server error occurred. Please try again later.');
            } else {
                console.error('API Error:', error.response.data.message || error.message);
            }
        } else if (error.request) {
            // Network Error (Request was made, but no response received)
            console.error('Network Error: Unable to reach the server');
        } else {
            // General Error (Error during setup or something unexpected)
            console.error('Error in setup:', error.message);
        }

        // Optionally, show a user-friendly message or redirect user to another page
        // For example: Show an error notification

        return Promise.reject(error);
    },
);

export const clearInterceptors = () => {
    Axios.interceptors.request.eject(requestInterceptor);
    Axios.interceptors.response.eject(responseInterceptor);
};

export default Axios;
