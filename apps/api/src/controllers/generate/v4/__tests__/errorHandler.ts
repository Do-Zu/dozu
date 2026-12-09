/* eslint-disable no-unused-vars */
import type { NextFunction, Request, Response } from 'express';

/** Stands in for the app's error middleware: an AppError becomes its HTTP status. */
export const errorHandler = (
    error: { statusCode?: number; message?: string },
    _req: Request,
    res: Response,
    _next: NextFunction
) => {
    res.status(error.statusCode ?? 500).json({ message: error.message });
};
