import mongoose, { Schema } from "mongoose";

/**
 * Per-package, per-date lock used to serialise booking creation for a slot so two
 * simultaneous requests cannot both pass the conflict check and insert overlapping
 * bookings. A lock document is acquired with an atomic upsert and expires at
 * `lockedUntil`; the TTL index is only a safety net for stale locks.
 */
export interface ISlotLock {
    packageId: mongoose.Types.ObjectId;
    /** Calendar date key ("YYYY-MM-DD", Asia/Dhaka) of the requested event. */
    date: string;
    /** Opaque owner token of the request currently holding the lock. */
    lockedBy: string;
    lockedUntil: Date;
    createdAt?: Date;
    updatedAt?: Date;
}

const slotLockSchema = new Schema<ISlotLock>(
    {
        packageId: {
            type: Schema.Types.ObjectId,
            ref: "CateringPackage",
            required: true,
        },
        date: {
            type: String,
            required: true,
        },
        lockedBy: {
            type: String,
            required: true,
        },
        lockedUntil: {
            type: Date,
            required: true,
        },
    },
    { timestamps: true },
);

slotLockSchema.index({ packageId: 1, date: 1 }, { unique: true });
slotLockSchema.index({ lockedUntil: 1 }, { expireAfterSeconds: 0 });

export const SlotLock = mongoose.model<ISlotLock>("SlotLock", slotLockSchema);
