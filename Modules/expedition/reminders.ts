import { once } from "events";
import { Client, Events } from "discord.js";
import { databaseReady } from "../../postgres";
import { getExpeditionUserSchema, loadExpeditionReminders } from "../queries";
import { EXPEDITION_REMINDER_MODE } from "./core";
import { getArea } from "./areas";
import { getExpeditionState } from "./state";

/** A user can only run a single dispatch, so one timer per user is enough. */
const reminderTimers = new Map<string, NodeJS.Timeout>();

const sendExpeditionReminder = async (client: Client, userId: string): Promise<void> => {
    if (!client.isReady()) await once(client, Events.ClientReady);

    // Re-check the reminder mode and the dispatch: the user may have changed
    // either while the timer was pending.
    const user = await getExpeditionUserSchema(userId);
    if (!user?.expeditionreminder) return;
    const dispatch = getExpeditionState(user).dispatch;
    if (!dispatch) return;

    // The timer is stale (e.g. replaced by a longer dispatch after a restore
    // race); re-arm it for the remaining time instead of announcing early.
    if (Date.now() < dispatch.readyAt) return scheduleExpeditionReminder(client, userId, dispatch.readyAt);

    const areaName = getArea(dispatch.areaId)?.name ?? "an unknown area";
    const dmUser = await client.users.fetch(userId);

    // Ping mode announces in the channel the dispatch was started from, falling
    // back to a DM when the channel is gone or the bot cannot send there.
    if (user.expeditionreminder === EXPEDITION_REMINDER_MODE.ping && dispatch.channelId) {
        try {
            const channel = await client.channels.fetch(dispatch.channelId);
            if (channel?.isSendable()) {
                await channel.send(`${dmUser} Your expedition to **${areaName}** has returned! Claim the rewards with \`/expedition\``);
                return;
            };
        } catch {
            // Channel unavailable: fall through to the DM fallback.
        };
    };

    await dmUser.send(
        `Your expedition to **${areaName}** has returned!\n` +
        `You can claim the rewards with \`/expedition\`\n` +
        `\n` +
        `-# You can use \`/reminder\` to disable expedition reminders`
    );
};

export const scheduleExpeditionReminder = (client: Client, userId: string, readyAt: number): void => {
    // The newest dispatch owns the reminder.
    const existing = reminderTimers.get(userId);
    if (existing) clearTimeout(existing);

    const timeout = setTimeout(() => {
        reminderTimers.delete(userId);
        void sendExpeditionReminder(client, userId).catch((error) => {
            console.error(`Failed to send expedition reminder to ${userId}:`, error);
        });
    }, Math.max(0, readyAt - Date.now()));
    timeout.unref?.();
    reminderTimers.set(userId, timeout);
};

/** Re-arms pending expedition reminders after a bot restart. */
export const restoreExpeditionReminders = async (client: Client): Promise<void> => {
    // The Setup handler starts before the boot migrations finish; wait for them
    // so a newly added column (like expeditionreminder) is guaranteed to exist.
    await databaseReady;

    const reminders = await loadExpeditionReminders();
    for (const reminder of reminders) {
        const readyAt = Number(reminder.readyat);
        if (!Number.isFinite(readyAt)) {
            console.warn(`Skipped expedition reminder for ${reminder.id}: invalid readyAt value.`);
            continue;
        };

        scheduleExpeditionReminder(client, reminder.id, readyAt);
    };
    console.log(`Finished reloading ${reminders.length} expedition reminders`);
};
