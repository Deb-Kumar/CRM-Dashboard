import mongoose, { type ClientSession } from 'mongoose';

interface CounterDoc {
  _id: string;
  seq: number;
}

const counterSchema = new mongoose.Schema<CounterDoc>({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 }
});

const CounterModel =
  mongoose.models.Counter || mongoose.model<CounterDoc>('Counter', counterSchema, 'counters');

export async function nextSequence(
  key: string,
  session?: ClientSession
): Promise<number> {
  const doc = await CounterModel.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session }
  );
  return doc.seq;
}

export async function generateCode(
  prefix: string,
  key: string,
  padLength = 6,
  session?: ClientSession
): Promise<string> {
  const seq = await nextSequence(key, session);
  return `${prefix}-${String(seq).padStart(padLength, '0')}`;
}
