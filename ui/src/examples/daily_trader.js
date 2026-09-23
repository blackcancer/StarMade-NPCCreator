/**
 * @fileoverview Cooldown-gated native Threns Ore sale with finite shared stock.
 *
 * The cooldown is committed with the sale receipt. Game effects still use
 * the native-save/reconciliation protocol, not a distributed SQL transaction.
 */

export const dailyTrader = {
  "blocks": {
    "languageVersion": 0,
    "blocks": [
      {
        "type": "npc_greeting",
        "x": 30,
        "y": 30,
        "fields": {
          "TEXT": "Welcome! Buy one Threns Ore for 500 credits with a 24-hour purchase cooldown, while stock lasts.",
          "MS": 2000,
          "PROJECT_ID": "daily_trader",
          "MODULE_ID": "main"
        },
        "inputs": {
          "CHOICES": {
            "block": {
              "type": "npc_choice",
              "fields": {
                "LABEL": "Buy 1 Threns Ore (500 cr)."
              },
              "inputs": {
                "ACTIONS": {
                  "block": {
                    "type": "npc_check_cooldown",
                    "fields": {
                      "ACTION_ID": "daily_deal",
                      "STATE": "expired"
                    },
                    "inputs": {
                      "THEN": {
                        "block": {
                          "type": "npc_stock_init",
                          "fields": {
                            "SHOP_ID": "daily_trader_stock",
                            "ITEM_TYPE": 488,
                            "QTY": 10
                          },
                          "next": {
                            "block": {
                              "type": "npc_stock_sell",
                              "fields": {
                                "SHOP_ID": "daily_trader_stock",
                                "ITEM_TYPE": 488,
                                "PRICE": 500,
                                "COUNT": 1,
                                "COOLDOWN_ID": "daily_deal",
                                "COOLDOWN_SEC": 86400
                              },
                              "inputs": {
                                "SOLD": {
                                  "block": {
                                    "type": "npc_say",
                                    "fields": {
                                      "TEXT": "Purchased 1 Threns Ore for 500 credits. Your next purchase is available in 24 hours.",
                                      "MS": 2000
                                    }
                                  }
                                },
                                "FAIL": {
                                  "block": {
                                    "type": "npc_say",
                                    "fields": {
                                      "TEXT": "Purchase refused. Check credits, inventory space and remaining stock; unresolved operations require review.",
                                      "MS": 2000
                                    }
                                  }
                                }
                              }
                            }
                          }
                        }
                      },
                      "ELSE": {
                        "block": {
                          "type": "npc_say",
                          "fields": {
                            "TEXT": "Your daily purchase is on cooldown. Return after 24 hours.",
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
                  "type": "npc_goback",
                  "fields": {
                    "LABEL": "Maybe later."
                  }
                }
              }
            }
          }
        }
      }
    ]
  }
};
