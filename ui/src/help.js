// help.js — Structured content for the Help tab

import { getLocale } from './i18n.js';

const HELP_HTML_EN = String.raw`
        <section class="help-hero">
          <div class="help-kicker">Integrated guide</div>
          <h2>StarMade NPC Creator Help</h2>
          <p>Build NPC dialog trees visually, generate Lua automatically, then import the Lua back without losing structure when possible.</p>
        </section>

        <section class="help-card">
          <h3>🚀 Quick workflow</h3>
          <ol class="help-steps">
            <li><strong>Start with a Greeting</strong> block — it is the mandatory root entry of the dialog.</li>
            <li><strong>Add Choice</strong> blocks under the greeting to give the player options.</li>
            <li><strong>Attach actions</strong> inside choices: hire crew, give items, quests, reputation, cooldowns…</li>
            <li><strong>Read the Lua Output</strong> panel on the right — it updates live after every edit.</li>
            <li><strong>Export JSON</strong> to save an editable project, or <strong>Download Lua</strong> to deploy to StarMade.</li>
          </ol>
        </section>

        <section class="help-grid">
          <article class="help-card" data-help-topic="dialog">
            <h3>📋 Dialog basics</h3>
            <ul>
              <li><strong>Greeting</strong> — required root node.</li>
              <li><strong>Choice</strong> — player button leading to actions or a sub-menu.</li>
              <li><strong>Say</strong> — NPC text. When another action follows, the player uses Continue; the display duration is not an automatic progression guarantee.</li>
              <li><strong>Say with choices</strong> — creates a sub-menu anywhere in a branch.</li>
              <li><strong>Confirm</strong> — prompts Yes / No before a sensitive action.</li>
              <li><strong>Go Back</strong> — returns the player to the parent dialog node.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="logic">
            <h3>✅ Branches vs 🧩 Expressions</h3>
            <ul>
              <li><strong>Branches</strong> are action blocks with THEN / ELSE outputs (readable, self-contained).</li>
              <li><strong>Expressions</strong> are composable condition pieces that plug into <em>If Condition</em>.</li>
              <li>Combine expressions with AND / OR / NOT for complex conditions.</li>
              <li>Use branches for simple checks; expressions for composed logic.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="variables">
            <h3>🧮 Variables</h3>
            <ul>
              <li><strong>Variable</strong> blocks are floating Lua constant declarations.</li>
              <li><strong>Var Reference</strong> connects a variable to a numeric field (prices, amounts, coordinates).</li>
              <li>Missing references produce a blocking warning before Lua generation.</li>
              <li>Variables are placed on the workspace, not inside the dialog tree.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="placeholders">
            <h3>💬 Text placeholders</h3>
            <div class="help-tags">
              <code>{name}</code><span>NPC name</span>
              <code>{partner}</code><span>NPC affinity</span>
              <code>{faction}</code><span>faction name</span>
              <code>{owner}</code><span>commander name</span>
              <code>{self}</code><span>NPC name (alias)</span>
              <code>{entity}</code><span>player name</span>
            </div>
            <p style="margin-top:8px;font-size:0.78rem;color:var(--text-secondary)">Use <code>%s</code> in Say with Value / Get Info to display a live stat.</p>
          </article>
        </section>

        <section class="help-card">
          <h3>🗂 Block categories — quick reference</h3>
          <div class="help-category-list">
            <div>
              <span style="--c:#1565c0">📋 Dialog</span>
              <p>Greeting (root), Say, Say with Choices, Say + Value, Confirm, Choice, Go Back.</p>
            </div>
            <div>
              <span style="--c:#6a1b9a">🧮 Variables</span>
              <p>Floating Lua constants and Var Reference inputs for prices, counts and coordinates.</p>
            </div>
            <div>
              <span style="--c:#1b5e20">👥 Crew</span>
              <p>Free Hire, Unhire, and priced Spawn Crew. Nonzero legacy hire prices block export until paid recruitment is qualified.</p>
            </div>
            <div>
              <span style="--c:#d84315">🛒 Items</span>
              <p>Give Credits, Take Item, Give Type, Sell Item, Give Meta Item, Check Inventory, Send Message.</p>
            </div>
            <div>
              <span style="--c:#283593">⚡ World</span>
              <p>Activate Block, Move NPC, Destroy Ship, Give Gravity, Call Tutorial.</p>
            </div>
            <div>
              <span style="--c:#546e7a">🔗 Sequences</span>
              <p>Sequence code and delayed blocks. Delayed scheduling is not qualified; unsupported configurations block export.</p>
            </div>
            <div>
              <span style="--c:#006064">💾 HSQLDB / Memory</span>
              <p>Memory Set/Increment, HSQLDB Get/Set/Increment — backed by the StarMade HSQLDB driver.</p>
            </div>
            <div>
              <span style="--c:#b71c1c">📜 Quests</span>
              <p>Advanced Quest Offer (state-aware), Quest Offer, Start, Set Step, Require Status/Step, Objective, Reward, Complete, Fail.</p>
            </div>
            <div>
              <span style="--c:#880e4f">⭐ Reputation</span>
              <p>Rep Add, Set, Reset, Get, Check — per NPC-ID reputation score.</p>
            </div>
            <div>
              <span style="--c:#004d40">⏱ Cooldowns</span>
              <p>Cooldown Set, Clear, Get Remaining, Check — time-gate daily rewards or repeatable actions.</p>
            </div>
            <div>
              <span style="--c:#33691e">📦 Stock</span>
              <p>Stock Init, Sell, Add, Reset, Get, Check — persistent shop inventory per shop ID.</p>
            </div>
            <div>
              <span style="--c:#795548">🚩 Flags &amp; World State</span>
              <p>Flag Set, Check Flag (DB), World State Set/Get, Get World, Check World — global and per-player persistence.</p>
            </div>
            <div>
              <span style="--c:#2e7d32">✅ Branches</span>
              <p>Check Credits, Player Value, Flag, Reputation, Cooldown, Stock, Flag DB, World State, Is At Block, Custom Condition, If Condition.</p>
            </div>
            <div>
              <span style="--c:#455a64">🧩 Expressions</span>
              <p>All <code>npc_cond_*</code> blocks: player value, flag, is-at-block, memory, quest status/step, reputation, cooldown, stock, flag DB, world, conversation state, AND/OR/NOT.</p>
            </div>
            <div>
              <span style="--c:#ad1457">🔧 Advanced</span>
              <p>Get Info (live stat display), Custom Hook (raw Lua), Set Conversation State, Delayed Follow-Up.</p>
            </div>
          </div>
        </section>

        <section class="help-grid">
          <article class="help-card" data-help-topic="quests">
            <h3>📜 Quest system</h3>
            <ul>
              <li>Quests are stored in the <code>npc_quests</code> HSQLDB table per player.</li>
              <li>Fields: <code>player</code>, <code>quest_id</code>, <code>status</code> (none/active/complete/failed), <code>step</code>.</li>
              <li><strong>Advanced Quest Offer</strong> checks status automatically before presenting the offer.</li>
              <li><strong>Quest Require Status/Step</strong> branch on persistent state without offering a new quest.</li>
              <li><strong>Quest Reward</strong> requires a quest ID and a stable reward operation ID: credits + item + reputation + flag, once per quest instance.</li>
              <li><strong>Quest Complete</strong> records completion only after confirming its optional reward. Full inventory follows <strong>Reward refused</strong>, leaving the quest active.</li>
              <li>Ambiguous delivery stops for reconciliation. Do not delete journal records or replay uncertain effects; game-save/SQL atomicity is not guaranteed.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="persistence">
            <h3>💾 Persistence (HSQLDB)</h3>
            <ul>
              <li>StarMade ships <code>lib/hsqldb.jar</code> — no external driver needed.</li>
              <li>Only consumed subsystems initialize their versioned tables. Missing/unknown quest or effect-journal schemas are preserved and refused.</li>
              <li>Tables: <code>npc_quests</code>, <code>npc_memory</code>, <code>npc_reputation</code>, <code>npc_cooldowns</code>, <code>npc_shop_stock</code>.</li>
              <li>World-state values are shared within the project: stored in <code>npc_world_state</code>, not per-player memory.</li>
              <li>Custom tables use HSQLDB Table and SQL Get/Set/Increment blocks; legacy Blockly type IDs containing <code>sqlite</code> do not select a SQLite driver.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="comments">
            <h3>📝 Comments</h3>
            <ul>
              <li>Add a Blockly comment to any block — it appears above the generated Lua.</li>
              <li>On import, comments before hook/node declarations are restored to the block.</li>
              <li>Use comments to document quest steps, expected states or design intent.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="disabled">
            <h3>⛔ Disabled blocks</h3>
            <ul>
              <li>Right-click → Disable to grey out any block.</li>
              <li>Hook functions emit inside <code>--[[ DISABLED … --]]</code>.</li>
              <li>All wiring (hook instance, setHook, addReaction, :add()) uses <code>-- [DISABLED]</code>.</li>
              <li>The full subtree inside a disabled Choice is also disabled automatically.</li>
              <li>Importing a Lua with disabled markers restores the block as disabled.</li>
            </ul>
          </article>
        </section>

        <section class="help-card" data-help-topic="import">
          <h3>📥 Import / Export</h3>
          <div class="help-do-dont">
            <div>
              <h4>✅ Good practice</h4>
              <ul>
                <li>Save your work as <strong>Export JSON</strong> while editing.</li>
                <li>Use <strong>Download Lua</strong> only when deploying to StarMade.</li>
                <li>Keep generated <code>-- [DISABLED]</code> markers if you want round-trip fidelity.</li>
                <li>Name your Script in the header field before downloading.</li>
              </ul>
            </div>
            <div>
              <h4>⚠️ Known limitations</h4>
              <ul>
                <li>Unsupported Lua retains its original source and diagnostics. Unrepresented statements block validated export; a Custom Hook is not a general fallback for arbitrary scripts.</li>
                <li>Generated Quest Objective metadata preserves its identity on import. Arbitrary Lua does not have a general round-trip equivalence guarantee.</li>
                <li>Manual Lua edits between export/import reduce round-trip quality.</li>
                <li>Inspect conversion diagnostics when importing native StarMade scripts; do not deploy an incomplete conversion.</li>
              </ul>
            </div>
          </div>
        </section>

        <section class="help-card">
          <h3>⚙ Installing the Lua in StarMade</h3>
          <ol class="help-steps">
            <li>Copy the generated <code>.lua</code> file into the server directory:<br>
                <code>StarMade/data/script/your_script.lua</code></li>
            <li>Launch StarMade and join your server as an admin.</li>
            <li><strong>Aim at the NPC</strong> with your crosshair until it is highlighted / selected.</li>
            <li>Open the chat and run the admin command:<br>
                <code>/creature_script your_script.lua</code></li>
            <li>The server confirms success: <em>[ADMIN COMMAND] [SUCCESS] script of … set to your_script.lua</em></li>
            <li>Talk to the NPC — the new dialog is active immediately (no restart required).</li>
          </ol>
          <p class="help-note">The command uses the <strong>currently selected entity</strong> from your crosshair. You must be an operator/admin. The filename is case-sensitive and must include the <code>.lua</code> extension.</p>
        </section>
`;

const HELP_HTML_FR = String.raw`
        <section class="help-hero">
          <div class="help-kicker">Guide intégré</div>
          <h2>Aide de StarMade NPC Creator</h2>
          <p>Construisez visuellement des arbres de dialogue PNJ, générez automatiquement le Lua, puis réimportez ce Lua sans perdre la structure quand c’est possible.</p>
        </section>

        <section class="help-card">
          <h3>🚀 Flux de travail rapide</h3>
          <ol class="help-steps">
            <li><strong>Commencez par un bloc Salutation</strong> — c’est l’entrée racine obligatoire du dialogue.</li>
            <li><strong>Ajoutez des blocs Choix</strong> sous la salutation pour proposer des options au joueur.</li>
            <li><strong>Branchez des actions</strong> dans les choix : équipage, objets, quêtes, réputation, délais…</li>
            <li><strong>Lisez la sortie Lua</strong> à droite — elle se met à jour en direct après chaque modification.</li>
            <li><strong>Exportez le JSON</strong> pour conserver un projet éditable, ou <strong>téléchargez le Lua</strong> pour le déployer dans StarMade.</li>
          </ol>
        </section>

        <section class="help-grid">
          <article class="help-card" data-help-topic="dialog">
            <h3>📋 Bases du dialogue</h3>
            <ul>
              <li><strong>Salutation</strong> — nœud racine obligatoire.</li>
              <li><strong>Choix</strong> — bouton joueur menant à des actions ou à un sous-menu.</li>
              <li><strong>Dire</strong> — texte PNJ. Si une action suit, le joueur utilise Continuer ; la durée d’affichage ne garantit pas une progression automatique.</li>
              <li><strong>Dire avec choix</strong> — crée un sous-menu n’importe où dans une branche.</li>
              <li><strong>Confirmer</strong> — demande Oui / Non avant une action sensible.</li>
              <li><strong>Retour</strong> — renvoie au nœud de menu parent.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="logic">
            <h3>✅ Branches vs 🧩 Expressions</h3>
            <ul>
              <li><strong>Branches</strong> : blocs d’action avec sorties ALORS / SINON, lisibles et autonomes.</li>
              <li><strong>Expressions</strong> : conditions composables à brancher dans <em>Si</em>. La planification différée reste non qualifiée et les configurations non prises en charge bloquent l’export.</li>
              <li>Combinez les expressions avec ET / OU / NON pour construire une logique complexe.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="variables">
            <h3>🧮 Variables</h3>
            <ul>
              <li>Les blocs <strong>Variable</strong> déclarent des constantes Lua flottantes.</li>
              <li><strong>Référence variable</strong> relie une variable à un champ numérique : prix, quantités, coordonnées.</li>
              <li>Les références manquantes bloquent la génération Lua avec un avertissement clair.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="placeholders">
            <h3>💬 Variables de texte</h3>
            <div class="help-tags">
              <code>{name}</code><span>nom du PNJ</span>
              <code>{partner}</code><span>affinité PNJ</span>
              <code>{faction}</code><span>nom de faction</span>
              <code>{owner}</code><span>nom du commandant</span>
              <code>{self}</code><span>nom du PNJ (alias)</span>
              <code>{entity}</code><span>nom du joueur</span>
            </div>
            <p style="margin-top:8px;font-size:0.78rem;color:var(--text-secondary)">Utilisez <code>%s</code> dans Dire + valeur / Lire info pour afficher une statistique en direct.</p>
          </article>
        </section>

        <section class="help-card">
          <h3>🗂 Catégories de blocs</h3>
          <div class="help-category-list">
            <div><span style="--c:#1565c0">📋 Dialogue</span><p>Salutation, Dire, Dire avec choix, Dire + valeur, Confirmer, Choix, Retour.</p></div>
            <div><span style="--c:#6a1b9a">🧮 Variables</span><p>Constantes Lua et références pour prix, quantités et coordonnées.</p></div>
            <div><span style="--c:#1b5e20">👥 Équipage</span><p>Recruter, renvoyer, faire apparaître un membre d’équipage avec branches complètes.</p></div>
            <div><span style="--c:#d84315">🛒 Objets</span><p>Crédits, inventaire, vente, type de bloc, objet méta et message HUD.</p></div>
            <div><span style="--c:#283593">⚡ Monde</span><p>Activer un bloc, déplacer le PNJ, détruire une entité, gravité, tutoriel.</p></div>
            <div><span style="--c:#546e7a">🔗 Séquences</span><p>Séquence automatique, attente conditionnelle et suivi différé.</p></div>
            <div><span style="--c:#006064">💾 HSQLDB / Mémoire</span><p>Mémoire, tables HSQLDB personnalisées, lecture, écriture et incrément.</p></div>
            <div><span style="--c:#b71c1c">📜 Quêtes</span><p>Offre avancée, démarrage, étape, objectif, récompense, réussite et échec.</p></div>
            <div><span style="--c:#880e4f">⭐ Réputation</span><p>Ajouter, définir, réinitialiser, afficher et vérifier la réputation.</p></div>
            <div><span style="--c:#004d40">⏱ Délais</span><p>Limiter les récompenses quotidiennes et actions répétables.</p></div>
            <div><span style="--c:#33691e">📦 Stock</span><p>Stock persistant de boutique : initialiser, vendre, ajouter, réinitialiser, lire, vérifier.</p></div>
            <div><span style="--c:#795548">🚩 Drapeaux & monde</span><p>Drapeaux persistants et état global du monde.</p></div>
            <div><span style="--c:#2e7d32">✅ Branches</span><p>Crédits, valeurs joueur, drapeaux, réputation, délais, stock, monde, position, condition custom.</p></div>
            <div><span style="--c:#455a64">🧩 Expressions</span><p>Blocs <code>npc_cond_*</code> pour conditions composables, ET / OU / NON inclus.</p></div>
            <div><span style="--c:#ad1457">🔧 Avancé</span><p>Lire info, hook Lua personnalisé, état de conversation, suivi différé.</p></div>
          </div>
        </section>

        <section class="help-grid">
          <article class="help-card" data-help-topic="quests">
            <h3>📜 Système de quêtes</h3>
            <ul>
              <li>Les quêtes sont stockées dans <code>npc_quests</code> par joueur.</li>
              <li>Champs : <code>player</code>, <code>quest_id</code>, <code>status</code>, <code>step</code>.</li>
              <li><strong>Proposition avancée</strong> vérifie automatiquement si la quête est déjà active ou terminée.</li>
              <li><strong>Récompense</strong> nécessite un identifiant de quête et un identifiant d’opération stable ; elle peut combiner crédits, objet, réputation et drapeau, une fois par instance.</li>
              <li><strong>Terminer</strong> valide sa récompense éventuelle avant la fin de quête. Un inventaire plein suit la branche de refus et laisse la quête active ; un effet incertain exige une réconciliation.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="persistence">
            <h3>💾 Persistance HSQLDB</h3>
            <ul>
              <li>StarMade fournit <code>lib/hsqldb.jar</code> — aucun pilote externe requis.</li>
              <li>Seuls les sous-systèmes utilisés initialisent leurs tables versionnées. Un schéma de quête ou de journal absent ou inconnu est préservé et refusé.</li>
              <li>Tables : <code>npc_quests</code>, <code>npc_memory</code>, <code>npc_reputation</code>, <code>npc_cooldowns</code>, <code>npc_shop_stock</code>.</li>
              <li>L’état monde est partagé dans le projet et stocké dans <code>npc_world_state</code>, pas dans la mémoire par joueur.</li>
              <li>Les anciens identifiants de blocs contenant <code>sqlite</code> ne sélectionnent pas un pilote SQLite ; les tables personnalisées utilisent HSQLDB.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="comments">
            <h3>📝 Commentaires</h3>
            <ul>
              <li>Un commentaire Blockly sur un bloc est recopié au-dessus du Lua généré.</li>
              <li>À l’import, les commentaires des hooks et nœuds sont restaurés quand possible.</li>
            </ul>
          </article>

          <article class="help-card" data-help-topic="disabled">
            <h3>⛔ Blocs désactivés</h3>
            <ul>
              <li>Clic droit → Désactiver pour griser un bloc.</li>
              <li>Les hooks désactivés sont émis dans <code>--[[ DISABLED … --]]</code>.</li>
              <li>Le câblage utilise <code>-- [DISABLED]</code> pour préserver le round-trip.</li>
            </ul>
          </article>
        </section>

        <section class="help-card" data-help-topic="import">
          <h3>📥 Import / Export</h3>
          <div class="help-do-dont">
            <div><h4>✅ Bonne pratique</h4><ul><li>Exportez en JSON pendant l’édition.</li><li>Téléchargez le Lua uniquement pour déployer.</li><li>Gardez les marqueurs <code>-- [DISABLED]</code> pour préserver la fidélité.</li></ul></div>
            <div><h4>⚠️ Limites connues</h4><ul><li>Le Lua non pris en charge conserve sa source et ses diagnostics ; les instructions non représentées bloquent l’export validé.</li><li>Un Hook personnalisé n’est pas une conversion universelle. Vérifiez les diagnostics des scripts StarMade natifs avant déploiement.</li><li>Les métadonnées d’Objectif de quête générées préservent son identité ; l’équivalence de tout Lua modifié manuellement n’est pas garantie.</li></ul></div>
          </div>
        </section>

        <section class="help-card">
          <h3>⚙ Installer le Lua dans StarMade</h3>
          <ol class="help-steps">
            <li>Copiez le fichier <code>.lua</code> généré dans <code>StarMade/data/script/votre_script.lua</code>.</li>
            <li>Lancez StarMade et rejoignez le serveur comme administrateur.</li>
            <li><strong>Visez le PNJ</strong> jusqu’à ce qu’il soit sélectionné.</li>
            <li>Dans le chat, lancez <code>/creature_script votre_script.lua</code>.</li>
            <li>Parlez au PNJ : le nouveau dialogue est actif immédiatement.</li>
          </ol>
          <p class="help-note">La commande utilise l’entité actuellement sélectionnée au viseur. Le nom de fichier est sensible à la casse et doit inclure <code>.lua</code>.</p>
        </section>
`;

const HELP_HTML_DE = String.raw`
  <section class="help-hero"><div class="help-kicker">Integrierter Leitfaden</div><h2>StarMade NPC Creator Hilfe</h2><p>Erstellen Sie NPC-Dialogbäume visuell, erzeugen Sie automatisch Lua und importieren Sie Lua nach Möglichkeit wieder ohne Strukturverlust.</p></section>
  <section class="help-card"><h3>🚀 Schneller Arbeitsablauf</h3><ol class="help-steps"><li>Beginnen Sie mit einem <strong>Begrüßung</strong>-Block.</li><li>Fügen Sie <strong>Auswahl</strong>-Blöcke für Spieleroptionen hinzu.</li><li>Verbinden Sie Aktionen: Crew, Gegenstände, Quests, Ruf, Abklingzeiten.</li><li>Prüfen Sie die Lua-Ausgabe rechts.</li><li>Exportieren Sie JSON zum Bearbeiten oder laden Sie Lua für StarMade herunter.</li></ol></section>
  <section class="help-card"><h3>🗂 Blockkategorien</h3><p>Dialog, Variablen, Crew, Gegenstände, Welt, Sequenzen, HSQLDB, Quests, Ruf, Abklingzeiten, Bestand, Flags und erweiterte Hooks.</p></section>
  <section class="help-card"><h3>⚙ Lua in StarMade installieren</h3><ol class="help-steps"><li>Kopieren Sie die erzeugte <code>.lua</code>-Datei nach <code>StarMade/data/script/</code>.</li><li>Treten Sie dem Server als Administrator bei.</li><li>Zielen Sie auf den NPC.</li><li>Führen Sie <code>/creature_script ihr_script.lua</code> aus.</li></ol></section>
`;

const HELP_HTML_ES = String.raw`
  <section class="help-hero"><div class="help-kicker">Guía integrada</div><h2>Ayuda de StarMade NPC Creator</h2><p>Cree árboles de diálogo para NPC de forma visual, genere Lua automáticamente e importe el Lua de vuelta sin perder la estructura cuando sea posible.</p></section>
  <section class="help-card"><h3>🚀 Flujo rápido</h3><ol class="help-steps"><li>Empiece con un bloque de <strong>Saludo</strong>.</li><li>Añada bloques de <strong>Opción</strong> para las respuestas del jugador.</li><li>Conecte acciones: tripulación, objetos, misiones, reputación y enfriamientos.</li><li>Revise la salida Lua a la derecha.</li><li>Exporte JSON para editar o descargue Lua para StarMade.</li></ol></section>
  <section class="help-card"><h3>🗂 Categorías de bloques</h3><p>Diálogo, variables, tripulación, objetos, mundo, secuencias, HSQLDB, misiones, reputación, enfriamientos, stock, indicadores y hooks avanzados.</p></section>
  <section class="help-card"><h3>⚙ Instalar Lua en StarMade</h3><ol class="help-steps"><li>Copie el archivo <code>.lua</code> generado en <code>StarMade/data/script/</code>.</li><li>Entre al servidor como administrador.</li><li>Apunte al NPC.</li><li>Ejecute <code>/creature_script su_script.lua</code>.</li></ol></section>
`;

const HELP_HTML_RU = String.raw`
  <section class="help-hero"><div class="help-kicker">Встроенное руководство</div><h2>Справка StarMade NPC Creator</h2><p>Создавайте деревья диалогов NPC визуально, автоматически генерируйте Lua и по возможности импортируйте Lua обратно без потери структуры.</p></section>
  <section class="help-card"><h3>🚀 Быстрый процесс</h3><ol class="help-steps"><li>Начните с блока <strong>Приветствие</strong>.</li><li>Добавьте блоки <strong>Вариант</strong> для ответов игрока.</li><li>Подключите действия: экипаж, предметы, квесты, репутацию и перезарядки.</li><li>Проверьте вывод Lua справа.</li><li>Экспортируйте JSON для редактирования или скачайте Lua для StarMade.</li></ol></section>
  <section class="help-card"><h3>🗂 Категории блоков</h3><p>Диалог, переменные, экипаж, предметы, мир, последовательности, HSQLDB, квесты, репутация, перезарядки, склад, флаги и расширенные hooks.</p></section>
  <section class="help-card"><h3>⚙ Установка Lua в StarMade</h3><ol class="help-steps"><li>Скопируйте созданный файл <code>.lua</code> в <code>StarMade/data/script/</code>.</li><li>Зайдите на сервер как администратор.</li><li>Наведитесь на NPC.</li><li>Выполните <code>/creature_script ваш_script.lua</code>.</li></ol></section>
`;

const HELP_HTML_JA = String.raw`
  <section class="help-hero"><div class="help-kicker">内蔵ガイド</div><h2>StarMade NPC Creator ヘルプ</h2><p>NPCのダイアログツリーを視覚的に作成し、Luaを自動生成し、可能な場合は構造を失わずにLuaを再インポートできます。</p></section>
  <section class="help-card"><h3>🚀 クイックワークフロー</h3><ol class="help-steps"><li><strong>あいさつ</strong>ブロックから開始します。</li><li>プレイヤーの選択肢として<strong>選択肢</strong>ブロックを追加します。</li><li>クルー、アイテム、クエスト、評判、クールダウンなどのアクションを接続します。</li><li>右側のLua出力を確認します。</li><li>編集用にJSONをエクスポートするか、StarMade用にLuaをダウンロードします。</li></ol></section>
  <section class="help-card"><h3>🗂 ブロックカテゴリ</h3><p>ダイアログ、変数、クルー、アイテム、ワールド、シーケンス、HSQLDB、クエスト、評判、クールダウン、在庫、フラグ、高度なフック。</p></section>
  <section class="help-card"><h3>⚙ StarMadeにLuaを導入</h3><ol class="help-steps"><li>生成した<code>.lua</code>ファイルを<code>StarMade/data/script/</code>へコピーします。</li><li>管理者としてサーバーへ参加します。</li><li>NPCを照準で選択します。</li><li><code>/creature_script your_script.lua</code>を実行します。</li></ol></section>
`;

const HELP_BY_LOCALE = { en: HELP_HTML_EN, fr: HELP_HTML_FR, de: HELP_HTML_DE, es: HELP_HTML_ES, ru: HELP_HTML_RU, ja: HELP_HTML_JA };

// Static localized authoring guidance fills the topics missing from the short
// help panels. Technical identifiers are preserved, not translated or executed.
const AUTHORING_DETAILS = {
  de: [
    ['dialog', '📋 Dialoggrundlagen', 'Eine Begrüßung ist die erforderliche Wurzel. Auswahl erzeugt Spieler-Schaltflächen; Text mit Auswahl öffnet ein Untermenü. Auf Text folgt eine weitere Aktion nur über Weiter, nicht automatisch nach der Anzeigedauer. Bestätigen bietet Ja/Nein; Zurück führt zum übergeordneten Menü.'],
    ['logic', '✅ Verzweigungen und Ausdrücke', 'Prüfblöcke besitzen Dann/Sonst-Ausgänge. Bedingungsausdrücke werden in Wenn eingesetzt und mit AND, OR und NOT kombiniert. Eine angeforderte Weltaktion ist noch kein bestätigter Abschluss. Verzögerte Ausführung ist nicht qualifiziert; nicht unterstützte Konfigurationen blockieren den Export.'],
    ['variables', '🧮 Variablen', 'Freistehende Variablenblöcke deklarieren Lua-Konstanten außerhalb des Dialogbaums. Referenzen verbinden Preise, Mengen oder Koordinaten damit. Fehlende Referenzen blockieren die Erzeugung. Laufzeitwerte aus Get-Blöcken müssen vor ihrer Verwendung erfolgreich gelesen werden; sie gehören zum jeweiligen Dialogkontext.'],
    ['placeholders', '💬 Textplatzhalter', '<code>{name}</code> und <code>{self}</code>: NPC-Name; <code>{partner}</code>: NPC-Affinität; <code>{faction}</code>: Fraktionsname; <code>{owner}</code>: Kommandantenname; <code>{entity}</code>: Spielername. <code>%s</code> zeigt in Text mit Wert oder Get Info einen gelesenen Laufzeitwert.'],
    ['quests', '📜 Quests', 'Die Tabelle <code>npc_quests</code> speichert pro Spieler <code>player</code>, <code>quest_id</code>, <code>status</code> (none/active/complete/failed) und <code>step</code>. Erweiterte Angebote prüfen den Status; Status-/Schrittprüfungen starten keine neue Quest. Belohnungen benötigen eine Quest-ID und eine stabile Operations-ID. Abschluss erfolgt erst nach bestätigter optionaler Belohnung; ein volles Inventar führt zur Ablehnung und lässt die Quest aktiv. Ungewisse Effekte erfordern einen Abgleich statt erneuter Auszahlung.'],
    ['persistence', '💾 Persistenz mit HSQLDB', 'StarMade enthält <code>lib/hsqldb.jar</code>. Nur verwendete Teilsysteme initialisieren ihre versionierten Tabellen; unbekannte Quest-/Journal-Schemata bleiben erhalten und werden abgelehnt. Tabellen: <code>npc_quests</code>, <code>npc_memory</code>, <code>npc_reputation</code>, <code>npc_cooldowns</code>, <code>npc_shop_stock</code>. <code>npc_world_state</code> wird im Projekt gemeinsam genutzt, nicht als Spielerspeicher. Eigene Tabellen verwenden HSQLDB; alte Block-IDs mit sqlite aktivieren keinen SQLite-Treiber.'],
    ['comments', '📝 Kommentare', 'Blockly-Kommentare erscheinen vor dem erzeugten Lua. Unterstützte Kommentare vor Hook- und Knotendeklarationen werden beim Import wiederhergestellt. Dokumentieren Sie damit erwartete Zustände, Questschritte und Absichten.'],
    ['disabled', '⛔ Deaktivierte Blöcke', 'Rechtsklick und Deaktivieren schaltet einen Block ab. Der Unterbaum einer deaktivierten Auswahl ist ebenfalls deaktiviert. Hook-Code bleibt kommentiert; Verbindungen tragen <code>-- [DISABLED]</code>. Bewahren Sie die Markierungen auf, damit der Import den deaktivierten Zustand wiederherstellen kann.'],
    ['import', '📥 Import und Export', 'Sichern Sie das editierbare Projekt als JSON; Lua dient der Bereitstellung. Nicht unterstützte Lua-Anweisungen behalten Originalquelle und Diagnosen und blockieren den validierten Export. Ein Custom Hook ist kein allgemeiner Konverter. Generierte Questziel-Metadaten behalten ihre Identität; für beliebig bearbeitetes Lua gibt es keine allgemeine Rundlaufgarantie. Prüfen Sie Berichte und exportieren Sie keine unvollständige Konvertierung. Der Skriptdateiname einschließlich .lua ist groß-/kleinschreibungssensitiv; prüfen Sie nach der Zuweisung die Serverbestätigung.'],
  ],
  es: [
    ['dialog', '📋 Fundamentos del diálogo', 'Saludo es la raíz obligatoria. Opción crea botones para el jugador; texto con opciones abre un submenú. Si otra acción sigue al texto, el jugador usa Continuar: la duración de visualización no garantiza avance automático. Confirmar ofrece Sí/No y Volver regresa al menú padre.'],
    ['logic', '✅ Ramas y expresiones', 'Los bloques de comprobación tienen salidas Entonces/Si no. Las expresiones se conectan a Si y se combinan con AND, OR y NOT. Solicitar una acción del mundo no confirma su finalización. La ejecución diferida no está validada; las configuraciones no compatibles bloquean la exportación.'],
    ['variables', '🧮 Variables', 'Los bloques de variable independientes declaran constantes Lua fuera del árbol. Sus referencias alimentan precios, cantidades y coordenadas. Una referencia ausente bloquea la generación. Los valores de ejecución leídos por bloques Get deben obtenerse correctamente antes de usarse y pertenecen al contexto del diálogo.'],
    ['placeholders', '💬 Marcadores de texto', '<code>{name}</code> y <code>{self}</code>: nombre del NPC; <code>{partner}</code>: afinidad del NPC; <code>{faction}</code>: nombre de facción; <code>{owner}</code>: nombre del comandante; <code>{entity}</code>: nombre del jugador. <code>%s</code> muestra un valor leído en texto con valor o Get Info.'],
    ['quests', '📜 Misiones', '<code>npc_quests</code> guarda por jugador <code>player</code>, <code>quest_id</code>, <code>status</code> (none/active/complete/failed) y <code>step</code>. La oferta avanzada comprueba el estado; comprobar estado/paso no inicia otra misión. Las recompensas requieren un ID de misión y un ID de operación estable. Completar confirma primero su recompensa opcional: un inventario lleno sigue la rama de rechazo y mantiene la misión activa. Los efectos inciertos requieren conciliación, no otra entrega.'],
    ['persistence', '💾 Persistencia HSQLDB', 'StarMade incluye <code>lib/hsqldb.jar</code>. Solo los subsistemas usados inicializan tablas versionadas; los esquemas de misión o diario desconocidos se conservan y rechazan. Tablas: <code>npc_quests</code>, <code>npc_memory</code>, <code>npc_reputation</code>, <code>npc_cooldowns</code>, <code>npc_shop_stock</code>. <code>npc_world_state</code> se comparte dentro del proyecto, no es memoria por jugador. Las tablas personalizadas usan HSQLDB; los antiguos ID de bloque con sqlite no seleccionan un controlador SQLite.'],
    ['comments', '📝 Comentarios', 'Los comentarios Blockly aparecen antes del Lua generado. Los comentarios compatibles situados antes de declaraciones de hooks o nodos se restauran al importar. Úselos para documentar pasos, estados esperados e intenciones.'],
    ['disabled', '⛔ Bloques desactivados', 'Use clic derecho y Desactivar. El subárbol de una opción desactivada también queda desactivado. El código del hook se conserva comentado y las conexiones llevan <code>-- [DISABLED]</code>. Mantenga los marcadores para restaurar el estado al importar.'],
    ['import', '📥 Importación y exportación', 'Guarde el proyecto editable como JSON y use Lua para desplegarlo. Las instrucciones Lua no compatibles conservan fuente original y diagnósticos y bloquean la exportación validada. Custom Hook no es un convertidor universal. Los metadatos de objetivos generados conservan su identidad; no hay garantía general para Lua modificado arbitrariamente. Revise los informes y no despliegue conversiones incompletas. El nombre del archivo, incluida la extensión .lua, distingue mayúsculas; compruebe la confirmación del servidor al asignarlo.'],
  ],
  ru: [
    ['dialog', '📋 Основы диалогов', 'Приветствие — обязательный корень. Вариант создаёт кнопку игрока; текст с вариантами открывает подменю. Если за текстом идёт действие, игрок нажимает Продолжить: длительность показа не гарантирует автоматический переход. Подтверждение предлагает Да/Нет, а Назад возвращает в родительское меню.'],
    ['logic', '✅ Ветвления и выражения', 'Блоки проверок имеют выходы Тогда/Иначе. Выражения подключаются к Если и объединяются через AND, OR и NOT. Запрос действия в мире ещё не подтверждает его завершение. Отложенное выполнение не квалифицировано; неподдерживаемые конфигурации блокируют экспорт.'],
    ['variables', '🧮 Переменные', 'Отдельные блоки переменных объявляют константы Lua вне дерева диалога. Ссылки передают их в цены, количества и координаты. Отсутствующая ссылка блокирует генерацию. Значения времени выполнения из блоков Get нужно успешно прочитать до использования; они принадлежат контексту конкретного диалога.'],
    ['placeholders', '💬 Подстановки текста', '<code>{name}</code> и <code>{self}</code>: имя NPC; <code>{partner}</code>: объект привязки NPC; <code>{faction}</code>: название фракции; <code>{owner}</code>: имя командира; <code>{entity}</code>: имя игрока. <code>%s</code> показывает прочитанное значение в тексте со значением или Get Info.'],
    ['quests', '📜 Квесты', '<code>npc_quests</code> хранит для каждого игрока <code>player</code>, <code>quest_id</code>, <code>status</code> (none/active/complete/failed) и <code>step</code>. Расширенное предложение проверяет статус; проверки статуса/этапа не запускают новый квест. Награда требует ID квеста и стабильного ID операции. Завершение сначала подтверждает необязательную награду: полный инвентарь ведёт в ветвь отказа и оставляет квест активным. Неопределённые эффекты требуют сверки, а не повторной выдачи.'],
    ['persistence', '💾 Хранение HSQLDB', 'В StarMade есть <code>lib/hsqldb.jar</code>. Только используемые подсистемы инициализируют версионированные таблицы; неизвестные схемы квестов/журнала сохраняются и отклоняются. Таблицы: <code>npc_quests</code>, <code>npc_memory</code>, <code>npc_reputation</code>, <code>npc_cooldowns</code>, <code>npc_shop_stock</code>. <code>npc_world_state</code> общий для проекта, а не память отдельного игрока. Пользовательские таблицы используют HSQLDB; старые ID блоков с sqlite не выбирают драйвер SQLite.'],
    ['comments', '📝 Комментарии', 'Комментарии Blockly помещаются перед сгенерированным Lua. Поддерживаемые комментарии перед объявлениями хуков и узлов восстанавливаются при импорте. Описывайте ими этапы квестов, ожидаемые состояния и намерения.'],
    ['disabled', '⛔ Отключённые блоки', 'Нажмите правой кнопкой и выберите отключение. Поддерево отключённого варианта тоже отключается. Код хука сохраняется в комментариях, а связи отмечаются <code>-- [DISABLED]</code>. Сохраняйте маркеры для восстановления состояния при импорте.'],
    ['import', '📥 Импорт и экспорт', 'Сохраняйте редактируемый проект в JSON, а Lua используйте для установки. Неподдерживаемые инструкции Lua сохраняют исходник и диагностику и блокируют проверенный экспорт. Custom Hook — не универсальный конвертер. Метаданные сгенерированных целей квеста сохраняют идентичность; для произвольно изменённого Lua общая гарантия обратимости отсутствует. Проверяйте отчёты и не устанавливайте неполные преобразования. Имя файла с расширением .lua чувствительно к регистру; после назначения проверьте подтверждение сервера.'],
  ],
  ja: [
    ['dialog', '📋 ダイアログの基本', 'あいさつが必須のルートです。選択肢はプレイヤーのボタン、選択肢付きテキストはサブメニューを作ります。テキストの後に操作がある場合は「続行」を押します。表示時間だけでは自動進行しません。確認は「はい／いいえ」を提示し、「戻る」は親メニューへ戻ります。'],
    ['logic', '✅ 分岐と条件式', '判定ブロックには成立時と不成立時の出力があります。条件式を「もし」に接続し、AND、OR、NOTで組み合わせます。ワールド操作の要求は完了の確認ではありません。遅延実行は未検証で、未対応の構成はエクスポートを停止します。'],
    ['variables', '🧮 変数', '独立した変数ブロックはダイアログツリー外でLua定数を宣言します。参照を価格、数量、座標へ接続します。参照先がないと生成を停止します。Getブロックの実行時の値は使用前に正常に読み取る必要があり、個々のダイアログのコンテキストに属します。'],
    ['placeholders', '💬 テキストの置換記号', '<code>{name}</code>と<code>{self}</code>：NPC名、<code>{partner}</code>：NPCの所属先、<code>{faction}</code>：派閥名、<code>{owner}</code>：指揮官名、<code>{entity}</code>：プレイヤー名。値付きテキストまたはGet Infoでは<code>%s</code>で読み取った実行時の値を表示します。'],
    ['quests', '📜 クエスト', '<code>npc_quests</code>はプレイヤーごとに<code>player</code>、<code>quest_id</code>、<code>status</code>（none/active/complete/failed）、<code>step</code>を保存します。高度な提案は状態を確認し、状態／段階の判定は新しいクエストを開始しません。報酬にはクエストIDと固定の操作IDが必要です。完了前に任意の報酬を確認します。インベントリが満杯なら拒否の分岐に進み、クエストは進行中のままです。不確かな効果は再配布せず照合します。'],
    ['persistence', '💾 HSQLDBの保存', 'StarMadeには<code>lib/hsqldb.jar</code>が含まれます。使用する機能だけがバージョン付きテーブルを初期化し、未知のクエスト／操作記録スキーマは保持して拒否します。テーブルは<code>npc_quests</code>、<code>npc_memory</code>、<code>npc_reputation</code>、<code>npc_cooldowns</code>、<code>npc_shop_stock</code>です。<code>npc_world_state</code>はプロジェクト内で共有し、個別プレイヤーのメモリではありません。独自テーブルもHSQLDBを使い、sqliteを含む旧ブロックIDはSQLiteドライバーを選択しません。'],
    ['comments', '📝 コメント', 'Blocklyのコメントは生成Luaの前に配置されます。対応するフックやノード宣言の前のコメントはインポートで復元されます。クエスト段階、期待する状態、設計意図の記録に使ってください。'],
    ['disabled', '⛔ 無効なブロック', '右クリックで無効化します。無効な選択肢の配下も無効になります。フックのコードはコメントとして保持され、接続には<code>-- [DISABLED]</code>が付きます。インポート時に状態を復元できるよう、このマーカーを保持してください。'],
    ['import', '📥 インポートとエクスポート', '編集用プロジェクトはJSONで保存し、導入にはLuaを使います。未対応のLua命令は元のソースと診断を保持し、検証済みエクスポートを停止します。Custom Hookは汎用変換器ではありません。生成されたクエスト目標のメタデータは識別情報を保持しますが、任意に編集されたLua全般の可逆性は保証しません。変換報告を確認し、不完全な変換を導入しないでください。.luaを含むファイル名は大文字小文字を区別します。割り当て後はサーバーの確認メッセージを確認してください。'],
  ],
};

// Authored static HTML only: no project names, diagnostics or imported source
// are interpolated here. Keep the same six safety topics in every locale.
const SAFETY_BY_LOCALE = {
  en: ['Persistence and safe deployment', [
    'Keep <code>projectId</code> and <code>moduleId</code> stable: 1–48 lowercase letters, digits or underscores, starting with a letter or digit. Renaming a displayed script must not silently select a different data scope.',
    'HSQLDB uses the installed StarMade driver and world save. Restore the complete world coherently, including player files and NPC data; do not mix older players with a newer database. No SQLite driver is required.',
    'A quest handover needs a quest ID, stable operation ID and target step. Its receipt and step commit together after native saving. Repeating the same operation does not withdraw again; a standalone Take Item is not journaled.',
    'Configure the purchase cooldown on Stock Sell when it belongs to that purchase. Separate actions are not automatically atomic. A paid activation request does not prove that a physical gate opened.',
    'An ambiguous effect requires reconciliation: do not erase receipts, locks or quest data to force a retry. Native saves and HSQLDB do not form one atomic transaction.',
    'Keep editable JSON and retained original Lua. Unsupported import statements block validated export; inspect diagnostics. Text followed by an action uses Continue. Select the correct NPC as administrator and verify the server confirmation after assigning Lua.',
  ]],
  fr: ['Persistance et déploiement sûr', [
    'Gardez <code>projectId</code> et <code>moduleId</code> stables : 1–48 lettres minuscules, chiffres ou tirets bas, avec une lettre ou un chiffre au début. Renommer le script affiché ne doit pas sélectionner implicitement d’autres données.',
    'HSQLDB utilise le pilote StarMade installé et la sauvegarde du monde. Restaurez le monde complet de manière cohérente, fichiers joueurs et données PNJ compris ; ne mélangez pas d’anciens joueurs avec une base plus récente. Aucun pilote SQLite n’est requis.',
    'Une remise de quête nécessite un identifiant de quête, un identifiant d’opération stable et une étape cible. Le reçu et l’étape sont validés ensemble après sauvegarde native. Répéter l’opération ne retire rien de plus ; Retirer un objet sans quête n’est pas journalisé.',
    'Configurez le cooldown dans Vente sur stock lorsqu’il appartient à cet achat. Des actions distinctes ne sont pas automatiquement atomiques. Une demande d’activation payante ne prouve pas l’ouverture physique d’une porte.',
    'Un effet incertain exige une réconciliation : n’effacez pas les reçus, verrous ou données de quête pour forcer une reprise. Les sauvegardes natives et HSQLDB ne constituent pas une transaction atomique unique.',
    'Conservez le JSON éditable et le Lua original retenu. Des instructions importées non représentées bloquent l’export validé ; consultez les diagnostics. Un texte suivi d’une action utilise Continuer. Sélectionnez le bon PNJ en administrateur et vérifiez la confirmation du serveur après affectation du Lua.',
  ]],
  de: ['Persistenz und sichere Bereitstellung', [
    '<code>projectId</code> und <code>moduleId</code> müssen stabil bleiben: 1–48 Kleinbuchstaben, Ziffern oder Unterstriche; das erste Zeichen muss ein Buchstabe oder eine Ziffer sein. Ein neuer Anzeigename darf nicht unbemerkt einen anderen Datenbereich auswählen.',
    'HSQLDB verwendet den installierten StarMade-Treiber und den Weltspeicherstand. Stellen Sie die gesamte Welt einschließlich Spielerdateien und NPC-Daten konsistent wieder her. Kombinieren Sie keine älteren Spielerdateien mit einer neueren Datenbank. Ein SQLite-Treiber ist nicht erforderlich.',
    'Eine Questübergabe benötigt Quest-ID, stabile Vorgangs-ID und Zielschritt. Beleg und Schritt werden nach dem nativen Speichern gemeinsam festgeschrieben. Eine Wiederholung entnimmt keine weiteren Gegenstände; eine einfache Gegenstandsentnahme ohne Quest wird nicht protokolliert.',
    'Konfigurieren Sie die Kauf-Abklingzeit im Bestandsverkauf, wenn sie zu diesem Kauf gehört. Getrennte Aktionen sind nicht automatisch atomar. Eine bezahlte Aktivierungsanforderung beweist nicht, dass sich ein Tor tatsächlich geöffnet hat.',
    'Ungewisse Effekte erfordern einen Abgleich: Löschen Sie keine Belege, Sperren oder Questdaten, um eine Wiederholung zu erzwingen. Native Speicherdateien und HSQLDB bilden keine gemeinsame atomare Transaktion.',
    'Bewahren Sie bearbeitbares JSON und das erhaltene ursprüngliche Lua auf. Nicht abgebildete Importanweisungen sperren den validierten Export; prüfen Sie die Diagnosen. Auf Text folgt eine Aktion über Weiter. Wählen Sie als Administrator den richtigen NPC aus und prüfen Sie nach der Lua-Zuweisung die Serverbestätigung.',
  ]],
  es: ['Persistencia y despliegue seguro', [
    'Mantenga estables <code>projectId</code> y <code>moduleId</code>: 1–48 letras minúsculas, dígitos o guiones bajos, empezando por una letra o un dígito. Cambiar el nombre mostrado no debe seleccionar silenciosamente otro ámbito de datos.',
    'HSQLDB utiliza el controlador instalado de StarMade y la partida del mundo. Restaure el mundo completo de forma coherente, incluidos los archivos de jugadores y los datos de NPC; no mezcle jugadores antiguos con una base más reciente. No se requiere un controlador SQLite.',
    'Una entrega de misión necesita un ID de misión, un ID de operación estable y un paso de destino. El recibo y el paso se confirman juntos tras el guardado nativo. Repetir la operación no retira más objetos; retirar objetos sin misión no utiliza este registro.',
    'Configure el enfriamiento de compra en la venta con existencias cuando pertenezca a esa compra. Las acciones separadas no son automáticamente atómicas. Una solicitud de activación pagada no demuestra que una puerta se haya abierto físicamente.',
    'Un efecto incierto requiere conciliación: no borre recibos, bloqueos ni datos de misión para forzar un reintento. Los guardados nativos y HSQLDB no forman una única transacción atómica.',
    'Conserve el JSON editable y el Lua original retenido. Las instrucciones importadas no representadas bloquean la exportación validada; revise los diagnósticos. El texto seguido de una acción utiliza Continuar. Seleccione el NPC correcto como administrador y compruebe la confirmación del servidor al asignar Lua.',
  ]],
  ru: ['Хранение данных и безопасная установка', [
    'Сохраняйте стабильные <code>projectId</code> и <code>moduleId</code>: 1–48 строчных латинских букв, цифр или символов подчёркивания; первый символ — буква или цифра. Изменение отображаемого имени не должно незаметно переключать область данных.',
    'HSQLDB использует установленный драйвер StarMade и сохранение мира. Восстанавливайте весь мир согласованно, включая файлы игроков и данные NPC; не совмещайте старые файлы игроков с более новой базой. Драйвер SQLite не нужен.',
    'Для сдачи предметов по квесту нужны ID квеста, стабильный ID операции и целевой этап. Запись операции и этап фиксируются вместе после нативного сохранения. Повтор не изымает предметы снова; обычное изъятие без квеста не использует этот журнал.',
    'Настраивайте задержку покупки в продаже со склада, если она относится к этой покупке. Отдельные действия не становятся атомарными автоматически. Оплаченный запрос активации не доказывает физическое открытие ворот.',
    'Неопределённый результат требует сверки: не удаляйте записи операций, блокировки или данные квеста ради повторной попытки. Нативные сохранения и HSQLDB не образуют единую атомарную транзакцию.',
    'Сохраняйте редактируемый JSON и исходный Lua. Непредставленные инструкции импорта блокируют проверенный экспорт; изучите диагностику. Переход от текста к действию выполняется кнопкой Продолжить. Выберите нужного NPC с правами администратора и проверьте подтверждение сервера после назначения Lua.',
  ]],
  ja: ['永続化と安全な導入', [
    '<code>projectId</code> と <code>moduleId</code> は変更せず維持してください。1–48文字の英小文字、数字、アンダースコアを使用し、先頭は英小文字または数字にします。表示名の変更でデータの保存範囲を暗黙に変えてはいけません。',
    'HSQLDB はインストール済みの StarMade ドライバーとワールドのセーブを使用します。プレイヤーファイルと NPC データを含むワールド全体を整合した状態で復元してください。古いプレイヤーファイルと新しいデータベースを混在させないでください。SQLite ドライバーは不要です。',
    'クエストの納品にはクエスト ID、固定の操作 ID、到達ステップが必要です。ネイティブ保存後に操作記録とステップを同時に確定します。同じ操作を繰り返しても再度引き落としません。クエストを指定しない通常のアイテム回収はこの記録を使いません。',
    '購入に付随するクールダウンは在庫販売ブロック内で設定してください。別々のアクションは自動的に一つの不可分な処理にはなりません。有料の起動要求だけでは、ゲートが実際に開いた証明にはなりません。',
    '効果が確定できない場合は照合が必要です。再試行のために操作記録、ロック、クエストデータを削除しないでください。ネイティブ保存と HSQLDB は単一のアトミックなトランザクションではありません。',
    '編集用 JSON と保持された元の Lua を保存してください。インポートで表現できない命令があると検証済みエクスポートは停止します。診断を確認してください。テキストの次に操作がある場合は「続行」を使います。管理者として正しい NPC を選択し、Lua の割り当て後にサーバーの確認メッセージを確認してください。',
  ]],
};

/**
 * Inject the structured Help tab HTML into the shell container.
 *
 * @param {string} [locale] Explicit locale for deterministic rendering; defaults to the active locale.
 * @returns {void}
 */
export function initHelpPanel(locale = getLocale()) {
  const el = document.getElementById('helpOutput');
  if (el) {
    const [title, items] = SAFETY_BY_LOCALE[locale] || SAFETY_BY_LOCALE.en;
    el.innerHTML = (HELP_BY_LOCALE[locale] || HELP_HTML_EN)
      + (AUTHORING_DETAILS[locale] || []).map(([topic, heading, body]) =>
        '<article class="help-card" data-help-topic="' + topic + '"><h3>' + heading + '</h3><p>' + body + '</p></article>').join('')
      + '<section class="help-card" data-help-topic="safety"><h3>' + title
      + '</h3><ul>' + items.map(item => '<li>' + item + '</li>').join('') + '</ul></section>';
  }
}
