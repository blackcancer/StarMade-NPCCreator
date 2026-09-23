/**
 * @fileoverview Toll Booth example workspace.
 *
 * Basic credit-gated access NPC with block activation on payment.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

export const tollBooth = {
  "blocks": {
    "languageVersion": 0,
    "blocks": [
      {
        "type": "npc_greeting",
        "fields": {
          "TEXT": "Halt! Access to this zone requires payment of 5 000 credits.",
          "MS": 2000,
          "PROJECT_ID": "toll_booth",
          "MODULE_ID": "main"
        },
        "inputs": {
          "CHOICES": {
            "block": {
              "type": "npc_choice",
              "fields": {
                "LABEL": "Pay the toll (5 000 cr)."
              },
              "inputs": {
                "ACTIONS": {
                  "block": {
                    "type": "npc_paid_activate",
                    "fields": {
                      "PRICE": 5000,
                      "X": 10,
                      "Y": 0,
                      "Z": 5,
                      "STATE": "false",
                      "PENDING_TEXT": "Activation pending. Continue to check again; no additional payment.",
                      "CONFIRM_LABEL": "Continue"
                    },
                    "inputs": {
                      "SUCCESS": {
                        "block": {
                          "type": "npc_say",
                          "fields": {
                            "TEXT": "Activation confirmed.",
                            "MS": 2000
                          }
                        }
                      },
                      "REFUSED": {
                        "block": {
                          "type": "npc_say",
                          "fields": {
                            "TEXT": "The activation request failed. Your 5 000 credits have been refunded.",
                            "MS": 2000
                          }
                        }
                      },
                      "NO_CREDITS": {
                        "block": {
                          "type": "npc_say",
                          "fields": {
                            "TEXT": "You don't have enough credits. The toll is 5 000 credits.",
                            "MS": 2000
                          }
                        }
                      }
                    }
                  }
                }
              },
              "next": {
                "block": {
                  "type": "npc_choice",
                  "fields": {
                    "LABEL": "Where is the gate exactly?"
                  },
                  "inputs": {
                    "ACTIONS": {
                      "block": {
                        "type": "npc_say",
                        "fields": {
                          "TEXT": "Install a Plex Door (block 122) at local coordinates 10, 0, 5 on this NPC's affinity structure. Opening a native door requires OFF, not ON. Use a persistent player-built ship or station; regenerated shops are refused before payment.",
                          "MS": 2000
                        }
                      }
                    }
                  },
                  "next": {
                    "block": {
                      "type": "npc_choice",
                      "fields": {
                        "LABEL": "What's beyond the gate?"
                      },
                      "inputs": {
                        "ACTIONS": {
                          "block": {
                            "type": "npc_say",
                            "fields": {
                              "TEXT": "The restricted research lab. Authorised personnel only.",
                              "MS": 2000
                            }
                          }
                        }
                      },
                      "next": {
                        "block": {
                          "type": "npc_goback",
                          "fields": {
                            "LABEL": "Farewell."
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        },
        "x": 30,
        "y": 30
      }
    ]
  }
};
