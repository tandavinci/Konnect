import { Response } from 'express';

export function success(res: Response, data: any, statusCode: number = 200) {
  return res.status(statusCode).json({ data });
}

export function created(res: Response, data: any) {
  return res.status(201).json({ data });
}

export function noContent(res: Response) {
  return res.status(204).send();
}
