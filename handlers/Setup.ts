import fs from "fs";
import { Client, Collection } from "discord.js";
import { BotHandler } from "../types";
import { getActiveAuctions, loadPullResets, loadRanking, updateUsersAndCache } from "../Modules/queries";
import { getDetailedStats, pullsToResetList, RoK, sleep } from "../Modules/functions";
import { activeAuctions } from "../Modules/components";
import { restoreExpeditionReminders } from "../Modules/expedition/reminders";

async function indexRanking() {
    let pass = 0, batchSize = 500;
    while (true) {
        const stats = await loadRanking(pass, batchSize);
        if (stats.length === 0) break;

        for (const account of stats) {
            if (account.battlechar) {
                const cstats = await getDetailedStats(account.battlechar, account, account.dungeon_classlevels);
                RoK.set(account.id, { name: account.name, id: account.id, char: account.battlechar, ep: cstats.ep });
            };
        };

        pass++;
        await sleep(500);
    };
};

const handler: BotHandler = {
    name: "Setup",
    execute: async (client: Client) => {

        // Load Blacklist
        const blacklist = JSON.parse(fs.readFileSync('Storage/blacklist.json', 'utf8')) as Record<string, string>;
        client.blacklist = new Collection(Object.entries(blacklist));

        // Load Active Auctions
        const auctions = await getActiveAuctions();
        for (const auction of auctions) {
            if (auction.ends_at) activeAuctions.set(auction.rowid, new Date(auction.ends_at));
        };

        // Load Pull Resets
        const users = await loadPullResets();
        for (const user of users) {
            if (user.lastpull) {
                let pullTimer = 45 * 60 * 1000;
                switch (user.premium) {
                    case 0: break;
                    case 1: pullTimer = 40 * 60 * 1000; break;
                    case 2: pullTimer = 40 * 60 * 1000; break;
                    case 3: pullTimer = 40 * 60 * 1000; break;
                    case 4: pullTimer = 35 * 60 * 1000; break;
                    case 5: pullTimer = 30 * 60 * 1000; break;
                    case 6: pullTimer = 30 * 60 * 1000; break;
                    case 7: pullTimer = 30 * 60 * 1000; break;
                    default: break;
                };

                pullsToResetList.add(user.id);
                setTimeout(async () => {
                    await updateUsersAndCache(client, user.id, {
                        updates: {
                            pullcount: { type: "set", value: 0 },
                        },
                    });

                    pullsToResetList.delete(user.id);
                }, Math.max(0, pullTimer + user.lastpull.getTime() - Date.now()));
            };
        };

        // Load Expedition Reminders
        void restoreExpeditionReminders(client);

        // Load Ranking
        indexRanking();
        setInterval(indexRanking, 6 * 60 * 60 * 1000); // 6h interval
    },
};

export default handler;
