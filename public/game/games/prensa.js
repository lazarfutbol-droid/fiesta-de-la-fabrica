// Pantalla del minijuego "La Prensa".
import { createPressVisuals, tileAt } from "../pressVisuals.js";

/**
 * ctx = { scene, factory, world, socket, ui, isCurrent() }
 * ui = { bigMessage, machineSays, feed, setStatus }
 */
export function createPrensa(ctx) {
  const { world, socket, ui } = ctx;
  const visuals = createPressVisuals(ctx.scene);

  socket.on("press:warn", ({ wave, tiles, warn, line }) => {
    if (!ctx.isCurrent()) return;
    visuals.warn(tiles, warn);
    ui.setStatus(`OLEADA ${wave}`);
    if (line) ui.machineSays(line);
  });

  socket.on("press:slam", ({ tiles }) => {
    if (!ctx.isCurrent()) return;
    visuals.slam(tiles);
    if (world.amIDead()) return;
    const p = world.myPosition();
    if (p && tiles.includes(tileAt(p.x, p.z))) {
      world.killMe();
      socket.emit("p:died");
      ui.bigMessage("¡TE APLASTARON!", 2200, "dead");
    }
  });

  return {
    id: "prensa",
    area: undefined, // usa la arena del centro
    deathText: (name) => `${name} fue prensado`,
    begin({ round }) {
      ctx.factory.pressHead.visible = false;
      visuals.show(true);
      ui.setStatus("OLEADA 0");
      ui.machineSays(round > 1 ? `Ronda ${round}. Otra vez a la prensa.` : "Bienvenidos a la prensa. Quédense donde no está rojo.");
    },
    end() {
      visuals.show(false);
      ctx.factory.pressHead.visible = true;
    },
    update(dt, time, camera) {
      visuals.update(dt, time);
      const shake = visuals.takeShake(dt);
      if (shake > 0 && camera) {
        camera.position.x += (Math.random() - 0.5) * shake * 0.8;
        camera.position.y += (Math.random() - 0.5) * shake * 0.8;
      }
    },
  };
}
