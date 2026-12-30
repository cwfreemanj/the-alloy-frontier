/** NPC dialogue content keyed by quest step (creative text is placeholder for the Creative Director). */
import type { Session } from '../state/Session';

export interface DialogueSpec {
  lines: string[];
  options: Array<{ label: string; kind: 'talk' | 'forge' | 'close' | 'merchant'; primary?: boolean }>;
}

export function orlaDialogue(s: Session): DialogueSpec {
  const step = s.step();
  if (!step)
    return {
      lines: ['"The forge is yours whenever you want it. Try a hotter heat, a different temper — every blade teaches you something."'],
      options: [
        { label: 'Use the forge', kind: 'forge', primary: true },
        { label: 'Farewell', kind: 'close' },
      ],
    };
  switch (step.id) {
    case 'commission':
      return {
        lines: [
          '"You\'re the new apprentice. Good. The Survey has commissioned a blade for the Dormant Foundry, and I want you to make it."',
          '"But nobody goes out of that gate with a borrowed sword. Here: iron, ironwood, a piece of ironglass. It\'ll make any one weapon you like. Sword, axe, staff, bow, whatever suits your hand."',
          '"The anvil\'s inside the hall. Make it, and we\'ll see how it holds up on the trail."',
        ],
        options: [{ label: 'Accept the commission (receive the makings)', kind: 'talk', primary: true }],
      };
    case 'quick_forge':
      // Nothing in hand and nothing to make it of: she lends a sword, once. After that she says where the iron is.
      if (s.canBorrowSword())
        return {
          lines: ['"Gone already? Take the old training sword off the wall, then. There\'s iron and ironwood up the trail, past the north gate. Fetch enough for a weapon of your own."'],
          options: [{ label: 'Take the training sword', kind: 'talk', primary: true }],
        };
      if (!s.canMakeWeapon())
        return {
          lines: ['"Iron and ironwood, up the trail past the north gate, or off Bram\'s shelf if you\'d sooner pay. One of each makes a dagger. More makes something better."'],
          options: [{ label: 'I\'ll be back', kind: 'close', primary: true }],
        };
      return {
        lines: ['"Start with a Quick Forge: a standard pattern, reliable and plain. Pick what you want to fight with. I\'ll show you the masterwork way when you\'ve brought me better makings."'],
        options: [
          { label: 'Use the forge', kind: 'forge', primary: true },
          { label: 'Later', kind: 'close' },
        ],
      };
    case 'first_blood':
      return {
        lines: ['"North gate, then the trail. The scavengers there will test you and your weapon both. Light attacks chain three times. Watch for the red glow on the ground — that\'s where a blow will land. Dodge through it or raise your guard."'],
        options: [{ label: 'On my way', kind: 'close', primary: true }],
      };
    case 'gather':
      return {
        lines: ['"Now something better. Five iron ore, two ironwood, three ironglass, and what\'s already in your bag counts. Look for veins with a blue shimmer — rich deposits make better steel. The quarry constructs raise shields: Guardbreaker (R) cracks them."'],
        options: [{ label: 'I\'ll be back', kind: 'close', primary: true }],
      };
    case 'return':
      return {
        lines: ['"Let me see… decent ore. Before you light the furnace, go look at Bram\'s stock. Know what coin buys, so you know what craft is worth."'],
        options: [{ label: 'Hand over the materials', kind: 'talk', primary: true }],
      };
    case 'compare':
      return { lines: ['"Bram\'s stall is across the square. Go on."'], options: [{ label: 'Of course', kind: 'close', primary: true }] };
    case 'masterwork':
      return {
        lines: [
          '"Now the real work. Heat the ingot, read the stress in the metal, and strike where it matters. A spread strike relieves a cross of metal; a focused strike drives deep into one spot. Never strike metal that\'s already relieved."',
          '"Ironglass in the alloy can wake something — if your forging is good enough."',
        ],
        options: [
          { label: 'Use the forge', kind: 'forge', primary: true },
          { label: 'Later', kind: 'close' },
        ],
      };
    case 'equip':
      return { lines: ['"A blade on the rack cuts nothing. Equip it (I)."'], options: [{ label: 'Right', kind: 'close', primary: true }] };
    case 'foundry':
      return {
        lines: [
          '"The Foundry Warden wakes when anyone nears its core. It sweeps wide, slams the ground and lunges across the hall. Read the glow, keep your stamina, and break its stance with heavy blows."',
          '"Shop steel would take you all night. Your edge won\'t."',
        ],
        options: [
          { label: 'Use the forge first', kind: 'forge' },
          { label: 'To the Foundry', kind: 'close', primary: true },
        ],
      };
    case 'report':
      return {
        lines: ['"You came back. And the Warden didn\'t. Let me see that blade."'],
        options: [{ label: 'Show Orla your weapon', kind: 'talk', primary: true }],
      };
    // The second quest, "Bench Marks" (docs/bench-marks.md).
    case 'survey':
      return {
        lines: [
          '"Before the Compact laid a road anywhere, it sent the Survey, and the Survey cut stones. A level groove with an arrow under it: a bench mark. Rest your staff in it and you know how high you stand."',
          '"There are nine out along the three paths, every one measured from this anvil. Nobody has read them since the Foundry woke. Take the staff by the door and start with the near ones."',
        ],
        options: [{ label: 'I\'ll read them', kind: 'talk', primary: true }],
      };
    case 'near_marks':
      return {
        lines: ['"West gate for the Cinder Steps, east for Frostbit Pass, south past the last house for Briar Gate. Each stone is at the far side of its ground. Any order you like."'],
        options: [{ label: 'On my way', kind: 'close', primary: true }],
      };
    case 'near_report':
      return {
        lines: [
          '"Three fingers low. All three?" Orla looks at the anvil for a while.',
          '"A stone can sink. Three stones don\'t sink the same three fingers. Go farther out, and we\'ll see if it\'s the ground or the staff."',
          '"Not dressed like that, though. Take this flax and use the workbench by the wall. Choose what goes in it yourself. And brew something with a herb in it for the road."',
        ],
        options: [{ label: 'Take the flax and mossbell', kind: 'talk', primary: true }],
      };
    case 'bench':
      return { lines: ['"The bench is downstairs, by the wall. Click a part and pick what it\'s made of. A cape from that flax would do."'], options: [{ label: 'Right', kind: 'close', primary: true }] };
    case 'brew':
      return { lines: ['"Open your bag and choose a potion, then add a herb before you brew it. Mossbell mends you while you walk."'], options: [{ label: 'Right', kind: 'close', primary: true }] };
    case 'middle_marks':
      return {
        lines: ['"Slagfall Gorge, the Glasswake Caves, Thornveil Deep. It\'s harder country than the near ground. Don\'t go until you\'re ready for it."'],
        options: [
          { label: 'Use the forge first', kind: 'forge' },
          { label: 'I\'ll be back', kind: 'close', primary: true },
        ],
      };
    case 'middle_report':
      return {
        lines: [
          '"Six stones and one mistake. So the mistake isn\'t out there."',
          '"The last three are up the side trails at the end of each path, and the Survey stopped going. You\'ll want harder metal than I gave you. Choose the core yourself this time. You know enough."',
        ],
        options: [{ label: 'Take Orla\'s pattern', kind: 'talk', primary: true }],
      };
    case 'core':
      return {
        lines: ['"Any weapon, shield or armor, so long as the core\'s your own choice. What metal have you brought back?"'],
        options: [
          { label: 'Use the forge', kind: 'forge', primary: true },
          { label: 'Later', kind: 'close' },
        ],
      };
    case 'far_marks':
      return {
        lines: ['"The Caldera Rim, the Glacier Crown, the Root Terrace. Something big has settled on every one of them. That\'s not work for one pair of hands, if you can find another."'],
        options: [
          { label: 'Use the forge first', kind: 'forge' },
          { label: 'To the last stones', kind: 'close', primary: true },
        ],
      };
    case 'level':
      return {
        lines: [
          '"Nine stones, and three fingers every time. They haven\'t sunk." Orla lays her palm flat on the anvil.',
          '"We\'ve risen. All of Emberhold, three fingers since the Foundry woke, and nobody spilled a cup. Something under us is getting to its feet."',
          '"And those three beasts weren\'t sitting on the stones. They were looking after them. I\'ll write to the Survey. You keep that edge on."',
        ],
        options: [{ label: 'Take Orla\'s last pattern', kind: 'talk', primary: true }],
      };
    default:
      return { lines: ['"Mm?"'], options: [{ label: 'Farewell', kind: 'close' }] };
  }
}
