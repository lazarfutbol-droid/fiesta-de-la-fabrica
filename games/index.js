// Banco de minijuegos. Para sumar uno nuevo: crear su archivo en esta carpeta y agregarlo a la lista.
//
// Cada minijuego exporta una función create(playerIds, send, onEnd) que devuelve:
//   { spawns, start(countdownMs), died(id) -> bool, left(id), stop() }
// y al terminar llama onEnd({ ranking, survivors }), donde ranking son grupos de ids por puesto.
const { createPressGame } = require("./prensa");
const { createMinesGame } = require("./minas");
const { createQualityGame } = require("./calidad");
const { createEscalatorGame } = require("./escalera");
const { createHuntGame } = require("./capataz");
const { createFloorGame } = require("./piso");
const { createSawGame } = require("./sierras");

const GAMES = [
  { id: "prensa", name: "La Prensa", create: createPressGame },
  { id: "minas", name: "Turno de Limpieza", create: createMinesGame },
  { id: "calidad", name: "Control de Calidad", create: createQualityGame },
  { id: "escalera", name: "Contramano", create: createEscalatorGame },
  { id: "capataz", name: "Hora de Salida", create: createHuntGame },
  { id: "piso", name: "Inventario", create: createFloorGame },
  { id: "sierras", name: "Sierras Sueltas", create: createSawGame },
];

module.exports = { GAMES };
