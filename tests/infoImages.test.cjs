const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");
const { AttachmentBuilder } = require("discord.js");

const BASE_IMAGE = "https://example.com/base.png";
const SKIN_IMAGE = "https://example.com/skin.png";
const CUSTOM_IMAGE = "https://example.com/custom.png";
const skin = {
    id: 7,
    cid: 1,
    name: "Test Skin",
    image: SKIN_IMAGE,
    obtain: "test",
};
const character = {
    id: 1,
    name: "Test Character",
    anime: "Test Anime",
    image: BASE_IMAGE,
    rarity: "S",
    gender: "F",
    getImage(premium, customImage, selectedSkin) {
        if (premium > 2 && customImage) return customImage;
        return selectedSkin === skin.id ? SKIN_IMAGE : BASE_IMAGE;
    },
};
const detailedStats = {
    class: -1,
    clvl: 0,
    ref: 0,
    lvl: 1,
    weaponicon: "",
    shieldicon: "",
    helmeticon: "",
    cuirassicon: "",
    glovesicon: "",
    bootsicon: "",
    runeicon: "",
    ring1icon: "",
    ring2icon: "",
    ring3icon: "",
    hp: 100,
    atk: 50,
    def: 25,
    ep: 1000,
    expertise: "None",
    uniqueids: [],
};

let activeUpdates = [];
let resolveEmbedImpl;
const infoPath = path.resolve(__dirname, "../build/slashCommands/info.js");
const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
    if (parent?.filename === infoPath) {
        switch (request) {
            case "../Modules/buttonInteractions":
                return { collectComponentUpdates: (_collector, callback) => activeUpdates.push(callback) };
            case "../Modules/functions":
                return {
                    search: () => character,
                    splitTitle: (value) => value,
                    baseHP: () => 100,
                    baseATK: () => 50,
                    baseDEF: () => 25,
                    baseEP: () => 10,
                    baseExpertise: () => "None",
                    getDetailedStats: async () => ({ ...detailedStats }),
                    rarity: () => "https://example.com/rarity.png",
                    rarityColor: () => 0,
                    getRefinement: () => "0",
                    customEmojis: { hp: "HP", atk: "ATK", def: "DEF" },
                    getClassLvl: () => 0,
                    getFragmentaLevel: () => 0,
                    formatNumberWithQuotes: String,
                };
            case "../Modules/classes":
                return { classes: [] };
            case "../Modules/skins":
                return { __esModule: true, default: class {}, skins: [skin] };
            case "../Modules/components":
                return { PageRow: {} };
            case "../Modules/queries":
                return {
                    getCharacterSchemasOfUser: async () => [],
                    getUserSchema: async () => null,
                    updateUsers: async () => undefined,
                };
            case "../Modules/ascensions":
                return { ascensions: {}, getAscensionRank: () => 0 };
            case "../Modules/imageCache":
                return { resolveEmbed: (...args) => resolveEmbedImpl(...args) };
        }
    }
    return originalLoad.call(this, request, parent, isMain);
};

let infoCommand;
try {
    infoCommand = require(infoPath).default;
} finally {
    Module._load = originalLoad;
}

function createHarness(flag, { cached = true, selectedSkin = false, customImage = false } = {}) {
    const replies = [];
    const edits = [];
    const resolved = [];
    const updates = [];
    activeUpdates = updates;

    resolveEmbedImpl = async (url, variant, name) => {
        resolved.push({ url, variant, name });
        if (!cached) return { url };
        const filename = `${name}.webp`;
        return {
            url: `attachment://${filename}`,
            file: new AttachmentBuilder(Buffer.from(url), { name: filename }),
        };
    };

    const stats = {
        chars: [character.id],
        premium: customImage ? 3 : 0,
        custom_skins: customImage ? { [character.id]: CUSTOM_IMAGE } : {},
        char_skin: selectedSkin ? { [character.id]: skin.id } : {},
        dungeon_classlevels: {},
        skins: [skin.id],
        battlechar: character.id,
    };
    const message = {
        createMessageComponentCollector: (options) => ({ options }),
    };
    const interaction = {
        user: {
            id: "user",
            username: "Tester",
            displayAvatarURL: () => "https://example.com/avatar.png",
        },
        options: {
            getUser: () => null,
            getString: (name) => {
                if (name === "characters") return character.name;
                if (name === "flag") return flag;
                return null;
            },
        },
        reply: async (payload) => {
            replies.push(payload);
            return message;
        },
        fetchReply: async () => ({
            attachments: new Map([
                ["old-character", { id: "old-character", name: "char-1.png" }],
                ["other", { id: "other", name: "other.png" }],
            ]),
        }),
        editReply: async (payload) => {
            edits.push(payload);
            return payload;
        },
    };

    return {
        interaction,
        author: { schema: stats },
        replies,
        edits,
        resolved,
        updates,
    };
}

function embedImage(payload) {
    return payload.embeds[0].toJSON().image.url;
}

test("owned info resolves the selected skin and references its cached attachment", async () => {
    const harness = createHarness("my", { selectedSkin: true, customImage: true });
    await infoCommand.execute(harness);

    assert.deepEqual(harness.resolved, [
        { url: SKIN_IMAGE, variant: "display", name: "char-1" },
    ]);
    const reply = harness.replies[0];
    assert.equal(embedImage(reply), "attachment://char-1.webp");
    assert.equal(reply.files.length, 1);
    assert.equal(reply.files[0].name, "char-1.webp");
});

test("owned info keeps the selected remote skin on a cache miss without an attachment", async () => {
    const harness = createHarness("my", { cached: false, selectedSkin: true });
    await infoCommand.execute(harness);

    assert.equal(harness.resolved[0].url, SKIN_IMAGE);
    const reply = harness.replies[0];
    assert.equal(embedImage(reply), SKIN_IMAGE);
    assert.equal(reply.files, undefined);
});

for (const flag of ["base", "my"]) {
    for (const cached of [true, false]) {
        test(`${flag} skin navigation pairs the ${cached ? "cached attachment" : "remote fallback"} with the embed`, async () => {
            const harness = createHarness(flag, { cached });
            await infoCommand.execute(harness);

            assert.ok(harness.updates.length > 0);
            await harness.updates[0]({ customId: "next" });

            assert.equal(harness.resolved.at(-1).url, SKIN_IMAGE);
            assert.equal(harness.edits.length, 1);
            const edit = harness.edits[0];
            assert.equal(embedImage(edit), cached ? "attachment://char-1.webp" : SKIN_IMAGE);
            assert.equal(edit.files?.[0]?.name, cached ? "char-1.webp" : undefined);
            assert.deepEqual(edit.attachments, [{ id: "other" }]);
        });
    }
}
