require("dotenv").config();

const fs = require("fs");
const { DateTime } = require("luxon");

const {
  Client,
  GatewayIntentBits,
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder
} = require("discord.js");

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const EVENTS_FILE = "./events.json";

const EVENT_TYPES = [
  { label: "Fromage 1", value: "fromage_1", emoji: "🧀" },
  { label: "Fromage 2", value: "fromage_2", emoji: "🧀" },
  { label: "Ruée à l'élixir 1", value: "ruee_elixir_1", emoji: "🧪" },
  { label: "Ruée à l'élixir 2", value: "ruee_elixir_2", emoji: "🧪" },
  { label: "Chasse", value: "chasse", emoji: "🏹" }
];

function loadEvents() {
  if (!fs.existsSync(EVENTS_FILE)) return [];

  try {
    return JSON.parse(fs.readFileSync(EVENTS_FILE, "utf8"));
  } catch {
    return [];
  }
}

function saveEvents(events) {
  fs.writeFileSync(EVENTS_FILE, JSON.stringify(events, null, 2));
}

function getEventLabel(value) {
  return EVENT_TYPES.find(e => e.value === value)?.label ?? value;
}

function getDefaultMessage(type) {
  switch (type) {
    case "fromage_1":
      return "🧀 Fromage 1 commence dans 10 minutes !";
    case "fromage_2":
      return "🧀 Fromage 2 commence dans 10 minutes !";
    case "ruee_elixir_1":
      return "🧪 Ruée à l'élixir 1 commence dans 10 minutes !";
    case "ruee_elixir_2":
      return "🧪 Ruée à l'élixir 2 commence dans 10 minutes !";
    case "chasse":
      return "🏹 Chasse commence dans 10 minutes !";
    default:
      return "L'événement commence dans 10 minutes !";
  }
}

function parseFrenchDateTime(dateText, timeText) {
  const dateTime = DateTime.fromFormat(
    `${dateText} ${timeText}`,
    "dd/MM/yyyy HH:mm",
    { zone: "Europe/Paris" }
  );

  if (!dateTime.isValid) return null;

  return dateTime.toJSDate();
}

function formatDateFr(dateIso) {
  return DateTime
    .fromISO(dateIso, { zone: "utc" })
    .setZone("Europe/Paris")
    .toFormat("dd/MM/yyyy HH:mm");
}

async function sendEventPing(event) {
  const channel = await client.channels.fetch(process.env.EVENT_CHANNEL_ID);

  await channel.send({
    content: `@everyone\n${event.message}`,
    allowedMentions: { parse: ["everyone"] }
  });
}

function startEventLoop() {
  setInterval(async () => {
    let events = loadEvents();
    const now = Date.now();

    let newEvents = [];
    let changed = false;

    for (const event of events) {
      const eventTime = new Date(event.dateTime).getTime();
      const pingTime = eventTime - 10 * 60 * 1000;

      if (Number.isNaN(eventTime)) {
        console.log(`🗑️ Event invalide supprimé : ${event.name}`);
        changed = true;
        continue;
      }

      if (eventTime < now) {
        console.log(`🗑️ Event expiré supprimé : ${event.name}`);
        changed = true;
        continue;
      }

      if (now >= pingTime) {
        try {
          await sendEventPing(event);

          console.log(`✅ Ping envoyé et event supprimé : ${event.name}`);
          changed = true;
          continue;
        } catch (err) {
          console.error("Erreur ping event :", err);

          newEvents.push(event);
          continue;
        }
      }

      newEvents.push(event);
    }

    if (changed) {
      saveEvents(newEvents);
    }
  }, 30 * 1000);
}

client.once(Events.ClientReady, () => {
  console.log(`✅ Connecté : ${client.user.tag}`);
  startEventLoop();
});

client.on(Events.InteractionCreate, async interaction => {
  if (interaction.isChatInputCommand() && interaction.commandName === "events") {
    const embed = new EmbedBuilder()
      .setTitle("📅 Gestion des événements")
      .setDescription("Choisis une action.")
      .setColor(0x2b2d31);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("event_create")
        .setLabel("Créer un événement")
        .setEmoji("➕")
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId("event_list")
        .setLabel("Voir les événements")
        .setEmoji("📋")
        .setStyle(ButtonStyle.Primary),

      new ButtonBuilder()
        .setCustomId("event_delete")
        .setLabel("Supprimer un événement")
        .setEmoji("🗑️")
        .setStyle(ButtonStyle.Danger)
    );

    return interaction.reply({
      embeds: [embed],
      components: [row],
      ephemeral: true
    });
  }

  if (interaction.isButton() && interaction.customId === "event_create") {
    const select = new StringSelectMenuBuilder()
      .setCustomId("event_type_select")
      .setPlaceholder("Choisis l'événement")
      .addOptions(
        EVENT_TYPES.map(e => ({
          label: e.label,
          value: e.value,
          emoji: e.emoji
        }))
      );

    const row = new ActionRowBuilder().addComponents(select);

    return interaction.reply({
      content: "📌 Quel événement veux-tu programmer ?",
      components: [row],
      ephemeral: true
    });
  }

  if (interaction.isButton() && interaction.customId === "event_list") {
    const events = loadEvents()
      .sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));

    if (events.length === 0) {
      return interaction.reply({
        content: "📭 Aucun événement à venir.",
        ephemeral: true
      });
    }

    const text = events
      .map(e => `• **${e.name}** — ${formatDateFr(e.dateTime)}`)
      .join("\n");

    return interaction.reply({
      content: `📋 **Événements à venir :**\n\n${text}`,
      ephemeral: true
    });
  }

  if (interaction.isButton() && interaction.customId === "event_delete") {
    const events = loadEvents()
      .sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));

    if (events.length === 0) {
      return interaction.reply({
        content: "📭 Aucun événement à supprimer.",
        ephemeral: true
      });
    }

    const select = new StringSelectMenuBuilder()
      .setCustomId("event_delete_select")
      .setPlaceholder("Choisis l'événement à supprimer")
      .addOptions(
        events.slice(0, 25).map(e => ({
          label: `${e.name} - ${formatDateFr(e.dateTime)}`,
          value: e.id
        }))
      );

    const row = new ActionRowBuilder().addComponents(select);

    return interaction.reply({
      content: "🗑️ Sélectionne l'événement à supprimer :",
      components: [row],
      ephemeral: true
    });
  }

  if (
    interaction.isStringSelectMenu() &&
    interaction.customId === "event_type_select"
  ) {
    const selectedType = interaction.values[0];
    const label = getEventLabel(selectedType);

    const modal = new ModalBuilder()
      .setCustomId(`event_modal_${selectedType}`)
      .setTitle(`Programmer : ${label}`);

    const dateInput = new TextInputBuilder()
      .setCustomId("event_date")
      .setLabel("Date au format JJ/MM/AAAA")
      .setPlaceholder("Exemple : 03/05/2026")
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const timeInput = new TextInputBuilder()
      .setCustomId("event_time")
      .setLabel("Heure au format HH:mm")
      .setPlaceholder("Exemple : 21:00")
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const messageInput = new TextInputBuilder()
      .setCustomId("event_message")
      .setLabel("Message personnalisé")
      .setPlaceholder(getDefaultMessage(selectedType))
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder().addComponents(dateInput),
      new ActionRowBuilder().addComponents(timeInput),
      new ActionRowBuilder().addComponents(messageInput)
    );

    return interaction.showModal(modal);
  }

  if (
    interaction.isStringSelectMenu() &&
    interaction.customId === "event_delete_select"
  ) {
    const eventId = interaction.values[0];
    const events = loadEvents();

    const eventToDelete = events.find(e => e.id === eventId);
    const newEvents = events.filter(e => e.id !== eventId);

    saveEvents(newEvents);

    return interaction.reply({
      content: eventToDelete
        ? `🗑️ Événement supprimé : **${eventToDelete.name}**`
        : "🗑️ Événement supprimé.",
      ephemeral: true
    });
  }

  if (
    interaction.isModalSubmit() &&
    interaction.customId.startsWith("event_modal_")
  ) {
    const selectedType = interaction.customId.replace("event_modal_", "");

    const dateText = interaction.fields.getTextInputValue("event_date");
    const timeText = interaction.fields.getTextInputValue("event_time");
    const customMessage = interaction.fields.getTextInputValue("event_message");

    const date = parseFrenchDateTime(dateText, timeText);

    if (!date) {
      return interaction.reply({
        content: "❌ Date ou heure invalide. Format attendu : `JJ/MM/AAAA` et `HH:mm`.",
        ephemeral: true
      });
    }

    if (date.getTime() <= Date.now()) {
      return interaction.reply({
        content: "❌ Impossible de programmer un événement dans le passé.",
        ephemeral: true
      });
    }

    const events = loadEvents();

    const newEvent = {
      id: Date.now().toString(),
      type: selectedType,
      name: getEventLabel(selectedType),
      dateTime: date.toISOString(),
      message: customMessage?.trim() || getDefaultMessage(selectedType),
      createdBy: interaction.user.id
    };

    events.push(newEvent);
    saveEvents(events);

    return interaction.reply({
      content:
        `✅ Événement programmé !\n\n` +
        `📌 **${newEvent.name}**\n` +
        `🕘 ${dateText} à ${timeText}\n` +
        `📣 Ping envoyé 10 minutes avant.`,
      ephemeral: true
    });
  }
});

client.login(process.env.DISCORD_TOKEN);