import { updateUsers } from "../Modules/queries";
import { EXPEDITION_REMINDER_MODE } from "../Modules/expedition/core";
import { SlashCommand } from '../types';

const exportCommand: SlashCommand = {
    name: 'reminder',
    async execute({ interaction, author }) {
        const reminder = interaction.options.getString('select');

        if (reminder === "pulls") {
            updateUsers(interaction.user.id, { pullreminder: { type: 'set', value: author.schema.pullreminder ? 0 : 1 } });
            return interaction.reply(`${author.schema.pullreminder ? "Disabled" : "Enabled"} pull reminders`);
        };

        if (reminder === "votes") {
            updateUsers(interaction.user.id, { votereminder: { type: 'set', value: author.schema.votereminder ? 0 : 1 } });
            return interaction.reply(`${author.schema.votereminder ? "Disabled" : "Enabled"} vote reminders`);
        };

        if (reminder === "expeditions") {
            const mode = interaction.options.getString('mode');

            // An explicit mode always enables (or re-points) the reminder.
            if (mode) {
                const value = mode === "ping" ? EXPEDITION_REMINDER_MODE.ping : EXPEDITION_REMINDER_MODE.dm;
                updateUsers(interaction.user.id, { expeditionreminder: { type: 'set', value } });
                return interaction.reply(`Enabled expedition reminders (${mode})`);
            };

            // No mode given: toggle between off and DM.
            updateUsers(interaction.user.id, { expeditionreminder: { type: 'set', value: author.schema.expeditionreminder ? EXPEDITION_REMINDER_MODE.off : EXPEDITION_REMINDER_MODE.dm } });
            return interaction.reply(`${author.schema.expeditionreminder ? "Disabled expedition reminders" : "Enabled expedition reminders (DM)"}`);
        };
    },
};

export default exportCommand;
